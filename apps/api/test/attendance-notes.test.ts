import ExcelJS from 'exceljs';
import { expect, it } from 'vitest';
import { addDays, dateKey, startOfDay } from '../src/platform/dates.js';
import { prisma } from '../src/platform/db.js';
import { call, login, setupTeacher } from './helpers.js';

const daysAgo = (n: number) => dateKey(addDays(startOfDay(), -n));
type Teacher = Awaited<ReturnType<typeof setupTeacher>>;

const mark = (t: Teacher, date: string, present: string[], notes?: Record<string, string>, lesson = 1) =>
  call('POST', `/api/teacher/groups/${t.group.id}/attendance`, {
    cookie: t.cookie,
    body: { date, lesson, presentStudentIds: present, notes, peopleOnPhoto: null, subtractedTeacher: false },
  });
const day = async (t: Teacher, date: string) =>
  (await call('GET', `/api/teacher/groups/${t.group.id}/attendance?date=${date}`, { cookie: t.cookie })).body.session;
const excuse = (cookie: string, studentId: string, body: unknown) =>
  call('PUT', `/api/teacher/students/${studentId}/absences`, { cookie, body });

it('опоздание считается посещением, болезнь и уважительная причина — пропусками; итоги везде одинаковы', async () => {
  const t = await setupTeacher(['Анна Один', 'Борис Два', 'Вера Три', 'Глеб Четыре']);
  const [late, sick, excused, absent] = t.students;
  const date = daysAgo(2);
  expect((await mark(t, date, [late.id], { [late.id]: 'LATE', [sick.id]: 'SICK', [excused.id]: 'EXCUSED' })).status).toBe(201);
  expect((await day(t, date)).notes).toEqual({ [late.id]: 'LATE', [sick.id]: 'SICK', [excused.id]: 'EXCUSED' });
  // Опоздавший получает балл за посещение, как и пришедший вовремя
  expect(await prisma.pointEvent.count({ where: { studentId: late.id, reasonName: 'Посещение' } })).toBe(1);

  const stats = await call('GET', `/api/teacher/groups/${t.group.id}/stats?from=${date}&to=${date}`, { cookie: t.cookie });
  const row = (id: string) => stats.body.students.find((s: { id: string }) => s.id === id);
  expect(row(late.id)).toMatchObject({ attended: 1, late: 1, missed: 0, unexcused: 0, attendanceRate: 1 });
  expect(row(sick.id)).toMatchObject({ attended: 0, late: 0, missed: 1, unexcused: 0, attendanceRate: 0 });
  expect(row(absent.id)).toMatchObject({ missed: 1, unexcused: 1 });

  const profile = await call('GET', '/api/student/profile', { cookie: await t.studentCookie(1) });
  expect(profile.body.attendance).toEqual({
    total: 1, attended: 0, late: 0, missed: 1, sick: 1, excused: 0, unexcused: 0,
    records: [{ date, lesson: 1, present: false, note: 'SICK' }],
  });

  const file = await call('GET', `/api/teacher/groups/${t.group.id}/stats.xlsx?from=${date}&to=${date}`, { cookie: t.cookie });
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(file.body as ArrayBuffer);
  const signs = [2, 3, 4, 5].map((n) => wb.getWorksheet('Посещаемость')!.getRow(n).getCell(2).value);
  expect(signs).toEqual(['О', 'Б', 'У', '✗']);
});

it('уточнение, не подходящее к присутствию, не сохраняется; чужой ученик и неизвестная причина отклоняются', async () => {
  const t = await setupTeacher(['Анна Один', 'Борис Два']);
  const other = await setupTeacher(['Чужой Ученик']);
  const [a, b] = t.students;
  const date = daysAgo(1);
  await mark(t, date, [a.id], { [a.id]: 'SICK', [b.id]: 'LATE' });
  expect((await day(t, date)).notes).toEqual({});
  expect((await mark(t, date, [a.id], { [other.students[0].id]: 'SICK' })).status).toBe(404);
  expect((await mark(t, date, [a.id], { [b.id]: 'TIRED' })).status).toBe(400);
  // То же правило держит база
  const session = await prisma.attendanceSession.findFirstOrThrow({ where: { groupId: t.group.id } });
  const row = { sessionId_studentId: { sessionId: session.id, studentId: a.id } };
  await expect(prisma.attendance.update({ where: row, data: { note: 'SICK' } })).rejects.toThrow();
});

it('переотметка без уточнений сохраняет подходящие прежние, с уточнениями — заменяет их', async () => {
  const t = await setupTeacher(['Анна Один', 'Борис Два']);
  const [a, b] = t.students;
  const date = daysAgo(1);
  await mark(t, date, [a.id], { [a.id]: 'LATE', [b.id]: 'SICK' });
  await mark(t, date, [a.id]);
  expect((await day(t, date)).notes).toEqual({ [a.id]: 'LATE', [b.id]: 'SICK' });
  await mark(t, date, [a.id, b.id]);
  expect((await day(t, date)).notes).toEqual({ [a.id]: 'LATE' });
  await mark(t, date, [a.id, b.id], {});
  expect((await day(t, date)).notes).toEqual({});
});

it('причина за период меняет только пропуски ученика в эти дни', async () => {
  const t = await setupTeacher(['Анна Один', 'Борис Два']);
  const [a, b] = t.students;
  await mark(t, daysAgo(5), []);
  await mark(t, daysAgo(4), [a.id], { [a.id]: 'LATE' });
  await mark(t, daysAgo(3), []);
  await mark(t, daysAgo(1), []);
  const period = { from: daysAgo(5), to: daysAgo(3) };
  expect((await excuse(t.cookie, a.id, { ...period, note: 'SICK' })).body).toEqual({ updated: 2 });
  expect((await day(t, daysAgo(5))).notes).toEqual({ [a.id]: 'SICK' });
  expect((await day(t, daysAgo(4))).notes).toEqual({ [a.id]: 'LATE' });
  expect((await day(t, daysAgo(1))).notes).toEqual({});
  const profile = await call('GET', `/api/teacher/students/${a.id}/profile`, { cookie: t.cookie });
  expect(profile.body.attendance).toMatchObject({ total: 4, attended: 1, late: 1, missed: 3, sick: 2, unexcused: 1 });
  expect((await excuse(t.cookie, a.id, { ...period, note: null })).body).toEqual({ updated: 2 });
  expect((await day(t, daysAgo(5))).notes).toEqual({});
  expect((await excuse(t.cookie, a.id, { from: daysAgo(1), to: daysAgo(3), note: 'SICK' })).status).toBe(400);
  expect((await excuse(t.cookie, a.id, { ...period, note: 'LATE' })).status).toBe(400);
  expect((await day(t, daysAgo(3))).presentStudentIds).not.toContain(b.id);
});

it('причину указывает только преподаватель группы, в архиве и чужой группе она не меняется', async () => {
  const t = await setupTeacher(['Анна Один']);
  const other = await setupTeacher(['Борис Два']);
  const student = t.students[0];
  await mark(t, daysAgo(2), []);
  const body = { from: daysAgo(3), to: daysAgo(1), note: 'EXCUSED' };
  expect((await excuse(other.cookie, student.id, body)).status).toBe(404);
  expect((await excuse(await t.studentCookie(0), student.id, body)).status).toBe(403);
  const parent = (await call('POST', `/api/teacher/students/${student.id}/parents`, { cookie: t.cookie })).body;
  expect((await excuse(await login(parent.login, parent.password), student.id, body)).status).toBe(403);

  // После перевода пропуски прежней группы остаются за её преподавателями
  await prisma.student.update({ where: { id: student.id }, data: { groupId: other.group.id } });
  expect((await excuse(other.cookie, student.id, body)).body).toEqual({ updated: 0 });
  await prisma.student.update({ where: { id: student.id }, data: { groupId: t.group.id } });
  await prisma.group.update({ where: { id: t.group.id }, data: { archivedAt: new Date() } });
  expect((await excuse(t.cookie, student.id, body)).status).toBe(409);
});
