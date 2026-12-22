import { expect, it } from 'vitest';
import { deleteTeacher } from '../src/modules/accounts/teacher-admin.service.js';
import { createGroup } from '../src/modules/groups/index.js';
import { prisma } from '../src/platform/db.js';
import { call, login, setupTeacher } from './helpers.js';

const statuses = (results: { status: number }[]) => results.map((r) => r.status).sort();
const times = <T>(n: number, run: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => run(i)));

it('одинаковые имена, добавленные одновременно, получают разные логины', async () => {
  const t = await setupTeacher(['Маша Иванова']);
  const names = { cookie: t.cookie, body: { names: ['Зоя Уникальная', 'Зоя Уникальная'] } };
  const added = await times(3, () => call('POST', `/api/teacher/groups/${t.group.id}/students`, names));
  expect(statuses(added)).toEqual([201, 201, 201]);
  const students = await prisma.student.findMany({ where: { groupId: t.group.id }, include: { account: true } });
  expect(new Set(students.map((s) => s.account.login)).size).toBe(7);
});

it('родителей у ученика не больше четырёх, даже если их выдают сразу и привязывают существующих', async () => {
  const t = await setupTeacher(['Маша Иванова', 'Петя Смирнов']);
  const [masha, petya] = t.students;
  const issue = (id: string) => call('POST', `/api/teacher/students/${id}/parents`, { cookie: t.cookie });
  expect(statuses(await times(6, () => issue(masha.id)))).toEqual([200, 200, 200, 200, 400, 400]);
  const brother = (await issue(petya.id)).body;
  const linked = await call('POST', `/api/teacher/students/${masha.id}/parents/link`, { cookie: t.cookie, body: { login: brother.login } });
  expect(linked.status).toBe(400);
  expect(await prisma.parentStudent.count({ where: { studentId: masha.id } })).toBe(4);
});

it('коллегу, добавленного дважды сразу, второй раз не пускает понятная ошибка', async () => {
  const t = await setupTeacher();
  const colleague = await setupTeacher([]);
  const { login: name } = await prisma.account.findUniqueOrThrow({ where: { id: colleague.teacher.accountId } });
  const add = () => call('POST', `/api/teacher/groups/${t.group.id}/teachers`, { cookie: t.cookie, body: { login: name } });
  const added = await times(2, add);
  expect(statuses(added)).toEqual([200, 409]);
});

it('группа, созданная во время удаления преподавателя, не исчезает вместе с ним', async () => {
  for (let i = 0; i < 8; i++) {
    const { teacher } = await setupTeacher([]);
    await prisma.group.deleteMany({ where: { teacherId: teacher.id } });
    const [created] = await Promise.allSettled([createGroup(teacher.id, 'Новая'), deleteTeacher(teacher.schoolId, teacher.id)]);
    if (created.status === 'fulfilled') expect(await prisma.group.count({ where: { id: created.value.id } })).toBe(1);
  }
});

it('команд не больше шести, а новая получает свободный цвет', async () => {
  const t = await setupTeacher();
  const path = `/api/teacher/groups/${t.group.id}/teams`;
  const made = await times(8, (i) => call('POST', path, { cookie: t.cookie, body: { name: `Команда ${i}` } }));
  expect(statuses(made)).toEqual([201, 201, 201, 201, 201, 201, 400, 400]);
  const teams = await prisma.team.findMany({ where: { groupId: t.group.id }, orderBy: { sortOrder: 'asc' } });
  await call('DELETE', `${path}/${teams[1].id}`, { cookie: t.cookie });
  const after = (await call('POST', path, { cookie: t.cookie, body: { name: 'Новая' } })).body as { color: string; name: string }[];
  expect(new Set(after.map((x) => x.color)).size).toBe(6);
  expect(after.at(-1)).toMatchObject({ name: 'Новая', color: teams[1].color });
});

it('повторная отметка старого урока не стирает баллы и посещение перешедшего ученика', async () => {
  const t = await setupTeacher(['Маша Иванова', 'Петя Смирнов']);
  const [masha, petya] = t.students;
  const mark = (presentStudentIds: string[]) => call('POST', `/api/teacher/groups/${t.group.id}/attendance`, {
    cookie: t.cookie, body: { presentStudentIds, peopleOnPhoto: null, subtractedTeacher: false },
  });
  await mark([masha.id, petya.id]);
  const target = (await call('POST', '/api/teacher/groups', { cookie: t.cookie, body: { name: 'Новая' } })).body.id;
  await call('POST', `/api/teacher/students/${masha.id}/move`, { cookie: t.cookie, body: { groupId: target } });
  expect((await mark([])).status).toBe(201);
  expect(await prisma.pointEvent.count({ where: { studentId: masha.id, reasonName: 'Посещение' } })).toBe(1);
  expect(await prisma.attendance.findMany({ where: { studentId: masha.id } })).toMatchObject([{ present: true }]);
  expect(await prisma.pointEvent.count({ where: { studentId: petya.id, reasonName: 'Посещение' } })).toBe(0);
  expect(await prisma.attendanceSession.findFirst({ where: { groupId: t.group.id } })).toMatchObject({ studentsTotal: 2 });
});

it('два сохранения события оставляют одно напоминание', async () => {
  const t = await setupTeacher();
  const path = `/api/teacher/groups/${t.group.id}/events`;
  const event = (await call('POST', path, { cookie: t.cookie, body: { title: 'Зачёт', date: '2030-03-15', remindDays: 1 } })).body;
  const saved = await times(4, (i) =>
    call('PUT', `${path}/${event.id}`, { cookie: t.cookie, body: { title: `Зачёт ${i}`, date: '2030-03-16', remindDays: 1 } }));
  expect(statuses(saved)).toEqual([200, 200, 200, 200]);
  expect(await prisma.post.count({ where: { groupId: t.group.id } })).toBe(1);
  await call('DELETE', `${path}/${event.id}`, { cookie: t.cookie });
  expect(await prisma.post.count({ where: { groupId: t.group.id } })).toBe(0);
});

it('новые пароли группы: каждый входит со своим, прежние сеансы закрыты', async () => {
  const t = await setupTeacher();
  const old = await t.studentCookie(0);
  const issued = (await call('POST', `/api/teacher/groups/${t.group.id}/reset-passwords`, { cookie: t.cookie, body: {} })).body;
  const list: { login: string; password: string }[] = issued.credentials ?? issued;
  expect(list).toHaveLength(3);
  for (const c of list) expect(await login(c.login, c.password)).toContain('hk_session=');
  expect((await call('GET', '/api/student/profile', { cookie: old })).status).toBe(401);
});
