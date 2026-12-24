import { expect, it } from 'vitest';
import type { Attention } from '@heroes/shared/api';
import { addDays, dateKey, dbDate, startOfDay } from '../src/platform/dates.js';
import { prisma } from '../src/platform/db.js';
import { call, setupTeacher } from './helpers.js';

const daysAgo = (n: number) => dateKey(addDays(startOfDay(), -n));
type Teacher = Awaited<ReturnType<typeof setupTeacher>>;

const mark = (t: Teacher, date: string, present: string[], notes: Record<string, string> = {}) =>
  call('POST', `/api/teacher/groups/${t.group.id}/attendance`, {
    cookie: t.cookie, body: { date, presentStudentIds: present, notes, peopleOnPhoto: null, subtractedTeacher: false },
  });
const assign = (t: Teacher, title: string, dueOn: string, studentIds: string[]) =>
  prisma.assignment.create({
    data: {
      groupId: t.group.id, title, dueOn: dbDate(dueOn), points: 1,
      students: { create: studentIds.map((studentId) => ({ studentId })) },
    },
  });
const inGroup = async (t: Teacher, cookie = t.cookie) =>
  (await call<Attention>('GET', `/api/teacher/groups/${t.group.id}/attention`, { cookie })).body;

it('в список попадают прогулы без причины, а болезнь и старые пропуски — нет', async () => {
  const t = await setupTeacher(['Анна Прогульщица', 'Борис Болеющий', 'Вера Прилежная', 'Глеб Прежний']);
  const [truant, sick, good, old] = t.students;
  for (const n of [1, 2, 3]) await mark(t, daysAgo(n), [good.id, old.id], { [sick.id]: 'SICK' });
  for (const n of [31, 32, 33]) await mark(t, daysAgo(n), [truant.id, sick.id, good.id]);
  const { students, from, to } = await inGroup(t);
  expect({ from, to }).toEqual({ from: daysAgo(29), to: daysAgo(0) });
  expect(students).toEqual([
    { id: truant.id, name: truant.name, group: { id: t.group.id, name: t.group.name }, lessons: 3, missed: 3, unexcused: 3, overdue: [] },
  ]);
});

it('три прогула из многих занятий — не повод: считается и доля', async () => {
  const t = await setupTeacher(['Анна Один', 'Борис Два']);
  const [a, b] = t.students;
  const sessions = Array.from({ length: 31 }, (_, i) => ({
    groupId: t.group.id, date: dbDate(daysAgo(1 + (i % 8))), lessonNumber: 1 + Math.floor(i / 8), studentsTotal: 2,
  }));
  for (const [i, data] of sessions.entries()) {
    await prisma.attendanceSession.create({
      data: { ...data, records: { create: [{ studentId: a.id, present: i >= 3 }, { studentId: b.id, present: i >= 4 }] } },
    });
  }
  // 3 из 31 меньше десятой части, 4 из 31 — больше
  expect((await inGroup(t)).students.map((s) => [s.name, s.unexcused, s.lessons])).toEqual([['Борис Два', 4, 31]]);
});

it('просроченные задания: сдал или ждёт проверки — не долг, вернули — долг; самые запущенные сверху', async () => {
  const t = await setupTeacher(['Анна Один', 'Борис Два', 'Вера Три']);
  const [a, b, c] = t.students;
  const all = [a.id, b.id, c.id];
  const first = await assign(t, 'Реферат', daysAgo(5), all);
  const second = await assign(t, 'Практическая 1', daysAgo(2), all);
  const third = await assign(t, 'Практическая 2', daysAgo(1), all);
  // Срок сегодня ещё не прошёл
  await assign(t, 'Зачёт', daysAgo(0), all);
  const work = (studentId: string, assignmentId: string, status: 'PENDING' | 'APPROVED' | 'RETURNED', minute = 0) =>
    prisma.studentWork.create({
      data: { studentId, assignmentId, title: 'Ответ', status, createdAt: new Date(Date.now() - 3600_000 + minute * 60_000) },
    });
  await work(a.id, first.id, 'APPROVED');
  await work(a.id, second.id, 'PENDING');
  await work(b.id, first.id, 'PENDING');
  await work(b.id, first.id, 'RETURNED', 5);
  await work(b.id, second.id, 'APPROVED');
  const { students } = await inGroup(t);
  expect(students.map((s) => [s.name, s.overdue.map((o) => o.title)])).toEqual([
    ['Вера Три', ['Реферат', 'Практическая 1', 'Практическая 2']],
    ['Борис Два', ['Реферат', 'Практическая 2']],
  ]);
  expect(students[0].overdue[0]).toEqual({ id: first.id, title: 'Реферат', subject: null, dueOn: daysAgo(5) });
  expect(third.title).toBe('Практическая 2');
});

it('на главной — только свои действующие группы; коллега видит список в группе, чужой — 404', async () => {
  const t = await setupTeacher(['Анна Один']);
  const colleague = await setupTeacher(['Чужой Ученик']);
  for (const n of [1, 2, 3]) await mark(t, daysAgo(n), []);
  const home = async (cookie: string) => (await call<Attention>('GET', '/api/teacher/attention', { cookie })).body.students;
  expect((await home(t.cookie)).map((s) => s.name)).toEqual(['Анна Один']);
  expect((await call('GET', `/api/teacher/groups/${t.group.id}/attention`, { cookie: colleague.cookie })).status).toBe(404);
  await prisma.groupTeacher.create({ data: { groupId: t.group.id, teacherId: colleague.teacher.id } });
  expect((await inGroup(t, colleague.cookie)).students).toHaveLength(1);
  expect(await home(colleague.cookie)).toEqual([]);
  expect((await call('GET', '/api/teacher/attention', { cookie: await t.studentCookie(0) })).status).toBe(403);
  await prisma.group.update({ where: { id: t.group.id }, data: { archivedAt: new Date() } });
  expect(await home(t.cookie)).toEqual([]);
});
