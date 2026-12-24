import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { SchoolRole } from '../src/generated/prisma/client';
import { hashPassword } from '../src/platform/credentials.js';
import { prisma } from '../src/platform/db.js';
import { call, login, setupTeacher } from './helpers.js';

const TIMES = [{ start: '08:30', end: '10:00' }, { start: '10:10', end: '11:40' }, { start: '12:10', end: '13:40' }];
/** Среда 14 октября 2026 года, седьмая учебная неделя — нечётная */
const at = (time: string, day = '2026-10-14') => vi.setSystemTime(new Date(`${day}T${time}:00`));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  at('09:00');
});
afterEach(() => { vi.useRealTimers(); });

type Teacher = Awaited<ReturnType<typeof setupTeacher>>;
interface Slot { id: string; weekday: number; lesson: number; week: string; room: string; subject: { name: string }; teacher: string }

/** Колледж: куратор создал группу и ведёт английский, лектор — базы данных и алгоритмы */
async function setupCollege(times: object[] = TIMES) {
  const school = await prisma.school.create({ data: { name: 'Колледж', kind: 'COLLEGE', lessonTimes: times } });
  const curator = await setupTeacher(['Анна Один', 'Борис Два'], school.id);
  const lecturer = await setupTeacher(['Вера Три'], school.id);
  const [english, databases, algorithms] = await Promise.all(['Английский', 'Базы данных', 'Алгоритмы'].map((name) =>
    prisma.subject.create({ data: { schoolId: school.id, name } })));
  const teach = (groupId: string, subjectId: string, teacherId: string) =>
    prisma.groupSubject.create({ data: { groupId, subjectId, teacherId } });
  await teach(curator.group.id, english!.id, curator.teacher.id);
  await teach(curator.group.id, databases!.id, lecturer.teacher.id);
  await teach(curator.group.id, algorithms!.id, lecturer.teacher.id);
  await prisma.groupTeacher.create({ data: { groupId: curator.group.id, teacherId: lecturer.teacher.id } });
  return { school, curator, lecturer, teach, english: english!.id, databases: databases!.id, algorithms: algorithms!.id };
}

const path = (t: Teacher) => `/api/teacher/groups/${t.group.id}/schedule`;
const add = (t: Teacher, body: object, cookie = t.cookie) => call('POST', path(t), { cookie, body });
const short = (slots: Slot[]) => slots.map((s) => `${s.weekday}.${s.lesson} ${s.week} ${s.subject.name}`);

async function admin(schoolId: string, role: SchoolRole) {
  const name = `a.${randomUUID().slice(0, 8)}`;
  const account = { create: { login: name, role: 'ADMIN' as const, passwordHash: await hashPassword('staff-test-123') } };
  await prisma.admin.create({ data: { name: role, role, school: { connect: { id: schoolId } }, account } });
  return login(name, 'staff-test-123');
}

it('создатель группы составляет неделю: занятое время не отдаётся, числитель и знаменатель делят одну пару', async () => {
  const c = await setupCollege();
  const first = await add(c.curator, { weekday: 3, lesson: 1, subjectId: c.databases, room: ' 305 ' });
  expect(first).toMatchObject({ status: 201, body: { times: TIMES, evenFirst: false } });
  expect(first.body.slots).toMatchObject([{ weekday: 3, lesson: 1, week: 'EVERY', room: '305', teacher: 'Тестовый учитель' }]);
  const busy = await add(c.curator, { weekday: 3, lesson: 1, week: 'ODD', subjectId: c.english });
  expect(busy).toMatchObject({ status: 409, body: { error: 'Это время уже занято: Базы данных' } });

  await add(c.curator, { weekday: 1, lesson: 2, week: 'EVEN', subjectId: c.english });
  expect((await add(c.curator, { weekday: 1, lesson: 2, subjectId: c.databases })).status).toBe(409);
  const both = await add(c.curator, { weekday: 1, lesson: 2, week: 'ODD', subjectId: c.algorithms });
  expect(short(both.body.slots)).toEqual(['1.2 ODD Алгоритмы', '1.2 EVEN Английский', '3.1 EVERY Базы данных']);

  // Правка: само занятие себе не мешает, чужое время по-прежнему занято
  const id = first.body.slots[0].id;
  const edit = (body: object) => call('PUT', `${path(c.curator)}/${id}`, { cookie: c.curator.cookie, body });
  expect((await edit({ weekday: 3, lesson: 1, subjectId: c.databases, room: 'Онлайн' })).body.slots.at(-1).room).toBe('Онлайн');
  expect((await edit({ weekday: 1, lesson: 2, subjectId: c.databases })).status).toBe(409);
  expect(short((await call('DELETE', `${path(c.curator)}/${id}`, { cookie: c.curator.cookie })).body.slots)).toHaveLength(2);
  expect((await call('DELETE', `${path(c.curator)}/${id}`, { cookie: c.curator.cookie })).status).toBe(404);
  expect((await call('DELETE', path(c.curator), { cookie: c.curator.cookie })).body.slots).toEqual([]);

  for (const wrong of [{ weekday: 8 }, { lesson: 9 }, { lesson: 0 }, { week: 'ANY' }, { room: 'к'.repeat(41) }]) {
    expect((await add(c.curator, { weekday: 1, lesson: 1, subjectId: c.english, ...wrong })).status).toBe(400);
  }
  const foreign = await prisma.subject.create({ data: { schoolId: c.school.id, name: 'История' } });
  expect((await add(c.curator, { weekday: 1, lesson: 1, subjectId: foreign.id })).status).toBe(404);
});

it('два запроса на одно время: занятие встаёт одно, второй получает понятный отказ', async () => {
  const c = await setupCollege();
  const both = await Promise.all([c.english, c.databases].map((subjectId) => add(c.curator, { weekday: 2, lesson: 1, subjectId })));
  expect(both.map((r) => r.status).sort()).toEqual([201, 409]);
  expect((await call('GET', path(c.curator), { cookie: c.curator.cookie })).body.slots).toHaveLength(1);
});

it('соавтор расписание видит, но не меняет; чужой не видит; в архиве оно закрыто', async () => {
  const c = await setupCollege();
  const slot = { weekday: 3, lesson: 1, subjectId: c.databases };
  const { body } = await add(c.curator, slot);
  expect((await call('GET', path(c.curator), { cookie: c.lecturer.cookie })).body.slots).toHaveLength(1);
  const { cookie } = c.lecturer;
  expect((await add(c.curator, { ...slot, lesson: 2 }, cookie)).status).toBe(403);
  expect((await call('DELETE', path(c.curator), { cookie })).status).toBe(403);
  expect((await call('DELETE', `${path(c.curator)}/${body.slots[0].id}`, { cookie })).status).toBe(403);
  const stranger = await setupTeacher(['Глеб Чужой']);
  expect((await call('GET', path(c.curator), { cookie: stranger.cookie })).status).toBe(404);
  // Занятие другой группы через свою не достать
  expect((await call('DELETE', `${path(stranger)}/${body.slots[0].id}`, { cookie: stranger.cookie })).status).toBe(404);
  expect((await call('GET', '/api/teacher/schedule', { cookie: await c.curator.studentCookie(0) })).status).toBe(403);

  const student = await c.curator.studentCookie(0);
  await call('POST', `/api/teacher/groups/${c.curator.group.id}/archive`, { cookie: c.curator.cookie });
  expect((await add(c.curator, { ...slot, lesson: 2 })).status).toBe(409);
  expect((await call('GET', '/api/student/schedule', { cookie: student })).body.slots).toEqual([]);
  expect((await call('GET', '/api/teacher/schedule', { cookie })).body.slots).toEqual([]);
});

it('студент и родитель видят неделю своей группы, преподаватель — свои занятия во всех группах и что отмечено', async () => {
  const c = await setupCollege();
  await add(c.curator, { weekday: 3, lesson: 1, subjectId: c.databases });
  await add(c.curator, { weekday: 3, lesson: 2, subjectId: c.english });
  await c.teach(c.lecturer.group.id, c.databases, c.lecturer.teacher.id);
  await add(c.lecturer, { weekday: 3, lesson: 3, subjectId: c.databases });

  const own = await call('GET', '/api/student/schedule', { cookie: await c.curator.studentCookie(0) });
  expect(short(own.body.slots)).toEqual(['3.1 EVERY Базы данных', '3.2 EVERY Английский']);
  const childId = c.curator.students[0].id;
  const issued = await call('POST', `/api/teacher/students/${childId}/parents`, { cookie: c.curator.cookie });
  const parent = await login(issued.body.login, issued.body.password);
  expect((await call('GET', `/api/parent/children/${childId}/schedule`, { cookie: parent })).body.slots).toHaveLength(2);
  const otherChild = `/api/parent/children/${c.lecturer.students[0].id}/schedule`;
  expect((await call('GET', otherChild, { cookie: parent })).status).toBe(404);

  await call('POST', `/api/teacher/groups/${c.curator.group.id}/attendance`, {
    cookie: c.lecturer.cookie, body: { lesson: 1, presentStudentIds: [], peopleOnPhoto: null, subtractedTeacher: false },
  });
  const { body } = await call('GET', '/api/teacher/schedule', { cookie: c.lecturer.cookie });
  expect(body.slots.map((s: Slot & { group: { id: string } }) => [s.lesson, s.group.id])).toEqual([
    [1, c.curator.group.id], [3, c.lecturer.group.id],
  ]);
  expect(body.markedToday).toEqual([{ groupId: c.curator.group.id, lesson: 1 }]);
});

it('отметка и экран занятия берут занятие преподавателя, которое идёт по звонкам', async () => {
  const c = await setupCollege();
  await add(c.curator, { weekday: 3, lesson: 1, subjectId: c.databases, room: '305' });
  await add(c.curator, { weekday: 3, lesson: 2, subjectId: c.english });
  await add(c.curator, { weekday: 3, lesson: 3, week: 'ODD', subjectId: c.algorithms });
  await add(c.curator, { weekday: 3, lesson: 3, week: 'EVEN', subjectId: c.english });
  const details = async (cookie: string) => (await call('GET', `/api/teacher/groups/${c.curator.group.id}`, { cookie })).body;
  const day = async (cookie: string, query = '') =>
    (await call('GET', `/api/teacher/groups/${c.curator.group.id}/attendance${query}`, { cookie })).body;

  const databases = { lesson: 1, subject: { id: c.databases, name: 'Базы данных' }, room: '305' };
  expect((await details(c.lecturer.cookie)).lessonNow).toEqual(databases);
  const opened = await day(c.lecturer.cookie);
  expect(opened.lesson).toBe(1);
  expect(opened.scheduled.map((l: { subject: { name: string } }) => l.subject.name)).toEqual(['Базы данных', 'Английский', 'Алгоритмы']);
  // Во время чужого занятия открывается своё прошедшее, номер можно выбрать и самому
  at('10:30');
  expect((await day(c.lecturer.cookie)).lesson).toBe(1);
  expect((await day(c.curator.cookie)).lesson).toBe(2);
  expect((await day(c.lecturer.cookie, '?lesson=2')).lesson).toBe(2);
  at('12:05');
  expect((await details(c.lecturer.cookie)).lessonNow).toMatchObject({ lesson: 3, subject: { name: 'Алгоритмы' } });
  // Прошлая среда была чётной: третьим у лектора ничего не стояло
  expect((await day(c.lecturer.cookie, '?date=2026-10-07')).lesson).toBe(1);

  // В четверг своих занятий нет: дисциплина не навязывается, отметка начинается с первого
  at('09:00', '2026-10-15');
  expect((await details(c.lecturer.cookie)).lessonNow).toBeNull();
  expect(await day(c.lecturer.cookie)).toMatchObject({ lesson: 1, scheduled: [] });
  // Пришёл на замену: подставляется занятие группы, которое сейчас идёт
  at('11:00', '2026-10-15');
  await add(c.curator, { weekday: 4, lesson: 2, subjectId: c.english });
  expect((await details(c.lecturer.cookie)).lessonNow).toBeNull();
  expect((await day(c.lecturer.cookie)).lesson).toBe(2);
});

it('без звонков отметка идёт по порядку неотмеченных', async () => {
  const c = await setupCollege([]);
  await add(c.curator, { weekday: 3, lesson: 2, subjectId: c.databases });
  await add(c.curator, { weekday: 3, lesson: 3, subjectId: c.databases });
  const url = `/api/teacher/groups/${c.curator.group.id}/attendance`;
  const next = async () => (await call('GET', url, { cookie: c.lecturer.cookie })).body.lesson;
  expect(await next()).toBe(2);
  const body = { lesson: 2, presentStudentIds: [], peopleOnPhoto: null, subtractedTeacher: false };
  await call('POST', url, { cookie: c.lecturer.cookie, body });
  expect(await next()).toBe(3);
  const { body: group } = await call('GET', `/api/teacher/groups/${c.curator.group.id}`, { cookie: c.lecturer.cookie });
  expect(group.lessonNow.lesson).toBe(2);
});

it('дисциплина уходит из группы вместе с занятиями, а новый преподаватель сразу виден в расписании', async () => {
  const c = await setupCollege();
  await add(c.curator, { weekday: 3, lesson: 1, subjectId: c.databases });
  await add(c.curator, { weekday: 4, lesson: 1, subjectId: c.databases });
  const base = `/api/teacher/groups/${c.curator.group.id}/subjects`;
  const { cookie } = c.curator;
  await prisma.teacher.update({ where: { id: c.curator.teacher.id }, data: { name: 'Куратор' } });
  const set = await call('POST', base, { cookie, body: { subjectId: c.databases, teacherId: c.curator.teacher.id } });
  const link = set.body.find((s: { subject: { id: string } }) => s.subject.id === c.databases);
  expect(link.scheduled).toBe(2);
  expect((await call('GET', path(c.curator), { cookie })).body.slots.map((s: Slot) => s.teacher)).toEqual(['Куратор', 'Куратор']);
  await call('DELETE', `${base}/${link.id}`, { cookie });
  expect((await call('GET', path(c.curator), { cookie })).body.slots).toEqual([]);
});

it('лекция потока открывается на общем занятии групп, а не на практике одной из них', async () => {
  const c = await setupCollege();
  await c.teach(c.lecturer.group.id, c.databases, c.lecturer.teacher.id);
  await add(c.curator, { weekday: 3, lesson: 1, subjectId: c.databases });
  await add(c.curator, { weekday: 3, lesson: 3, subjectId: c.databases });
  await add(c.lecturer, { weekday: 3, lesson: 3, subjectId: c.databases });
  const { cookie } = c.lecturer;
  const stream = await call('POST', '/api/teacher/streams', {
    cookie, body: { name: 'Лекция', groupIds: [c.curator.group.id, c.lecturer.group.id], subjectId: c.databases },
  });
  const url = `/api/teacher/streams/${stream.body[0].id}/attendance`;
  expect((await call('GET', url, { cookie })).body.lesson).toBe(3);
  expect((await call('GET', `${url}?lesson=1`, { cookie })).body.lesson).toBe(1);
  expect((await call('GET', `${url}?lesson=9`, { cookie })).status).toBe(400);
  expect((await call('GET', `${url}?date=2026-10-13`, { cookie })).body.lesson).toBe(1);
});

it('звонки: видит вся администрация, меняют директор и заместитель, время идёт по порядку', async () => {
  const c = await setupCollege([]);
  const [director, deputy, clerk] = await Promise.all((['DIRECTOR', 'DEPUTY', 'STAFF'] as const).map((r) => admin(c.school.id, r)));
  const save = (cookie: string, times: object[], evenFirst = false) =>
    call('PUT', '/api/admin/bells', { cookie, body: { times, evenFirst } });
  expect((await call('GET', '/api/admin/bells', { cookie: clerk! })).body).toEqual({ times: [], evenFirst: false });
  expect((await save(clerk!, TIMES)).status).toBe(403);
  expect((await save(c.curator.cookie, TIMES)).status).toBe(403);
  expect((await save(deputy!, TIMES, true)).body).toEqual({ times: TIMES, evenFirst: true });
  // Первая неделя чётная: тогда 14 октября — чётная неделя
  await add(c.curator, { weekday: 3, lesson: 1, week: 'EVEN', subjectId: c.databases });
  const { body } = await call('GET', `/api/teacher/groups/${c.curator.group.id}`, { cookie: c.lecturer.cookie });
  expect(body.lessonNow.lesson).toBe(1);
  for (const wrong of [
    [{ start: '10:00', end: '08:30' }],
    [TIMES[1]!, TIMES[0]!],
    [{ start: '8:30', end: '10:00' }],
    [{ start: '08:30', end: '24:00' }],
    Array.from({ length: 9 }, (_, i) => ({ start: `0${i}:00`, end: `0${i}:30` })),
  ]) {
    expect((await save(director!, wrong)).status).toBe(400);
  }
  expect((await call('GET', '/api/admin/bells', { cookie: director! })).body.times).toEqual(TIMES);
});
