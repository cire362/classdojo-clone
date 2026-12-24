import { expect, it } from 'vitest';
import type { CalendarMonth, Deadline } from '@heroes/shared/api';
import { addDays, dateKey, startOfDay } from '../src/platform/dates.js';
import { prisma } from '../src/platform/db.js';
import { studentReport } from '../src/modules/reports/index.js';
import { call, login, setupTeacher } from './helpers.js';

type Teacher = Awaited<ReturnType<typeof setupTeacher>>;
const inDays = (n: number) => dateKey(addDays(startOfDay(), n));

function form(fields: Record<string, string | string[]>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) for (const v of [value].flat()) data.append(key, v);
  return data;
}
const base = (t: Teacher) => `/api/teacher/groups/${t.group.id}/assignments`;
const create = (t: Teacher, fields: Record<string, string | string[]>, cookie = t.cookie) =>
  call('POST', base(t), { cookie, raw: form(fields) });
const answer = async (cookie: string, id: string) =>
  (await call('POST', `/api/student/assignments/${id}/answers`, { cookie, raw: form({ text: 'Готово' }) })).body;
const deadlines = async (cookie: string) => (await call<Deadline[]>('GET', '/api/student/deadlines', { cookie })).body;

/** Группа колледжа, где преподаватель сам ведёт дисциплину «Базы данных» */
async function withSubject(names: string[]) {
  const school = await prisma.school.create({ data: { name: 'Колледж', kind: 'COLLEGE' } });
  const t = await setupTeacher(names, school.id);
  const subject = await prisma.subject.create({ data: { schoolId: school.id, name: 'Базы данных' } });
  await prisma.groupSubject.create({ data: { groupId: t.group.id, subjectId: subject.id, teacherId: t.teacher.id } });
  return { t, school, subject };
}

it('задание помнит дисциплину, баллы за ответ попадают в её сводку; чужую дисциплину выбрать нельзя', async () => {
  const { t, school, subject } = await withSubject(['Анна Один']);
  const created = await create(t, { title: 'Отчёт', points: '4', subjectId: subject.id });
  expect(created.status).toBe(201);
  expect(created.body[0]).toMatchObject({ title: 'Отчёт', subject: { id: subject.id, name: 'Базы данных' } });
  const student = await t.studentCookie(0);
  const [mine] = await answer(student, created.body[0].id);
  expect(mine).toMatchObject({ subject: { name: 'Базы данных' }, status: 'PENDING' });
  await call('PUT', `${base(t)}/${mine.id}/answers/${mine.works[0].id}`, { cookie: t.cookie, body: { status: 'APPROVED' } });
  const event = await prisma.pointEvent.findFirstOrThrow({ where: { studentId: t.students[0].id, reasonName: 'Задание: Отчёт' } });
  expect(event).toMatchObject({ value: 4, subjectId: subject.id });

  const report = await studentReport(t.students[0].id, t.teacher.id, { from: inDays(-1), to: inDays(0) });
  expect(report.assignments).toMatchObject([{ title: 'Отчёт (Базы данных)', status: 'APPROVED', points: 4 }]);

  // Дисциплина есть в учреждении, но группа её не изучает
  const foreign = await prisma.subject.create({ data: { schoolId: school.id, name: 'История' } });
  expect((await create(t, { title: 'x', subjectId: foreign.id })).status).toBe(404);
  // Удалённая дисциплина уходит из задания, само задание остаётся
  await prisma.subject.delete({ where: { id: subject.id } });
  expect((await call('GET', base(t), { cookie: t.cookie })).body[0]).toMatchObject({ title: 'Отчёт', subject: null });
});

it('своя дисциплина в группе отмечена для того, кто смотрит', async () => {
  const { t, school } = await withSubject(['Анна Один']);
  const colleague = await setupTeacher(['Борис Два'], school.id);
  await prisma.groupTeacher.create({ data: { groupId: t.group.id, teacherId: colleague.teacher.id } });
  const mine = async (cookie: string) =>
    (await call('GET', `/api/teacher/groups/${t.group.id}`, { cookie })).body.subjects.map((s: { mine: boolean }) => s.mine);
  expect(await mine(t.cookie)).toEqual([true]);
  expect(await mine(colleague.cookie)).toEqual([false]);
});

it('срок в календаре: ученик и родитель видят только выданное ему и состояние, преподаватель — сколько сдали', async () => {
  const { t, subject } = await withSubject(['Анна Один', 'Борис Два']);
  const [anna, boris] = t.students;
  const month = { path: `/api/teacher/groups/${t.group.id}/events?month=2030-03`, student: '/api/student/events?month=2030-03' };
  const all = (await create(t, { title: 'Отчёт', dueOn: '2030-03-31', subjectId: subject.id })).body[0];
  await create(t, { title: 'Пересдача', dueOn: '2030-03-10', target: 'students', studentId: [boris.id] });
  await create(t, { title: 'Апрель', dueOn: '2030-04-01' });
  await create(t, { title: 'Без срока' });
  const annaCookie = await t.studentCookie(0);
  await answer(annaCookie, all.id);

  const see = async (path: string, cookie: string) => (await call<CalendarMonth>('GET', path, { cookie })).body;
  const report = { id: all.id, title: 'Отчёт', subject: 'Базы данных', dueOn: '2030-03-31' };
  expect(await see(month.path, t.cookie)).toMatchObject({
    events: [],
    deadlines: [
      { title: 'Пересдача', subject: null, dueOn: '2030-03-10', status: null, progress: { submitted: 0, assigned: 1 } },
      { ...report, status: null, progress: { submitted: 1, assigned: 2 } },
    ],
  });
  expect((await see(month.student, annaCookie)).deadlines).toEqual([{ ...report, status: 'PENDING', progress: null }]);
  expect((await see(month.student, await t.studentCookie(1))).deadlines.map((d) => [d.title, d.status])).toEqual([
    ['Пересдача', 'NONE'], ['Отчёт', 'NONE'],
  ]);
  await prisma.group.update({ where: { id: t.group.id }, data: { parentsEnabled: true } });
  const issued = (await call('POST', `/api/teacher/students/${anna.id}/parents`, { cookie: t.cookie })).body;
  const parent = await login(issued.login, issued.password);
  expect((await see(`/api/parent/children/${anna.id}/events?month=2030-03`, parent)).deadlines.map((d) => d.title)).toEqual(['Отчёт']);
});

it('на главной ученика — несданное и возвращённое по порядку сроков; задания при этом остаются новыми', async () => {
  const { t } = await withSubject(['Анна Один']);
  const student = await t.studentCookie(0);
  const add = async (title: string, dueOn?: string) => (await create(t, dueOn ? { title, dueOn } : { title })).body[0].id as string;
  await add('Через неделю', inDays(7));
  await add('Просрочено', inDays(-2));
  await add('Без срока');
  const sent = await add('На проверке', inDays(1));
  const back = await add('Вернули', inDays(2));
  await answer(student, sent);
  const work = (await answer(student, back)).find((a: { id: string }) => a.id === back).works[0].id;
  await call('PUT', `${base(t)}/${back}/answers/${work}`, { cookie: t.cookie, body: { status: 'RETURNED', comment: 'Доделать' } });

  await prisma.assignmentStudent.updateMany({ where: { studentId: t.students[0].id }, data: { seenAt: null } });
  const unseen = async () => (await call('GET', '/api/notifications', { cookie: student })).body.assignments;
  const before = await unseen();
  expect((await deadlines(student)).map((d) => [d.title, d.status])).toEqual([
    ['Просрочено', 'NONE'], ['Вернули', 'RETURNED'], ['Через неделю', 'NONE'],
  ]);
  expect(before).toBeGreaterThan(0);
  expect(await unseen()).toBe(before);

  await call('POST', `/api/teacher/groups/${t.group.id}/archive`, { cookie: t.cookie });
  expect(await deadlines(student)).toEqual([]);
});

it('сроки на главной — только для ученика', async () => {
  const { t } = await withSubject(['Анна Один']);
  expect((await call('GET', '/api/student/deadlines', { cookie: t.cookie })).status).toBe(403);
  expect((await call('GET', '/api/student/deadlines', {})).status).toBe(401);
});
