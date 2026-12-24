import { expect, it } from 'vitest';
import { prisma } from '../src/platform/db.js';
import { call, login, setupTeacher } from './helpers.js';

const NEXT = 'мой-новый-пароль';
const change = (role: 'student' | 'parent' | 'teacher', cookie: string, currentPassword: string, newPassword = NEXT) =>
  call('POST', `/api/${role}/me/password`, { cookie, body: { currentPassword, newPassword } });
const signIn = (loginName: string, password: string) => call('POST', '/api/auth/login', { body: { login: loginName, password } });

it('студент меняет свой пароль: другие устройства и QR-карточка перестают работать, соседа это не касается', async () => {
  const t = await setupTeacher(['Маша Иванова', 'Петя Смирнов']);
  const [masha, petya] = t.students;
  const { cards } = (await call('POST', `/api/teacher/groups/${t.group.id}/login-cards`, { cookie: t.cookie, body: {} })).body;
  const token = (id: string) => cards.find((c: { studentId: string }) => c.studentId === id).token;
  const byCard = (id: string) => call('POST', '/api/auth/qr', { body: { token: token(id) } });
  const here = await login(masha.login, masha.password);
  const other = await login(masha.login, masha.password);

  // Неудачная попытка ничего не меняет
  const wrong = await change('student', here, 'не-тот-пароль');
  expect([wrong.status, wrong.body.error]).toEqual([400, 'Текущий пароль указан неверно']);
  expect((await change('student', here, masha.password, 'short')).status).toBe(400);
  expect((await call('GET', '/api/student/profile', { cookie: other })).status).toBe(200);
  expect(await prisma.loginCard.count({ where: { studentId: masha.id } })).toBe(1);

  expect((await change('student', here, masha.password)).status).toBe(200);
  expect((await call('GET', '/api/student/profile', { cookie: here })).status).toBe(200);
  expect((await call('GET', '/api/student/profile', { cookie: other })).status).toBe(401);
  expect((await signIn(masha.login, masha.password)).status).toBe(401);
  expect((await signIn(masha.login, NEXT)).status).toBe(200);
  expect((await byCard(masha.id)).status).toBe(400);
  expect((await byCard(petya.id)).status).toBe(200);

  // Забытый новый пароль преподаватель сбрасывает как обычно
  const reset = await call('POST', `/api/teacher/students/${masha.id}/reset-password`, { cookie: t.cookie });
  expect((await signIn(masha.login, NEXT)).status).toBe(401);
  expect((await signIn(masha.login, reset.body.password)).status).toBe(200);
});

it('родитель меняет свой пароль; вход ребёнка остаётся прежним', async () => {
  const t = await setupTeacher(['Маша Иванова']);
  const issued = (await call('POST', `/api/teacher/students/${t.students[0].id}/parents`, { cookie: t.cookie })).body;
  const here = await login(issued.login, issued.password);
  const other = await login(issued.login, issued.password);
  expect((await change('parent', here, 'не-тот-пароль')).status).toBe(400);
  expect((await change('parent', here, issued.password)).status).toBe(200);
  expect((await call('GET', '/api/parent/children', { cookie: here })).status).toBe(200);
  expect((await call('GET', '/api/parent/children', { cookie: other })).status).toBe(401);
  expect((await signIn(issued.login, issued.password)).status).toBe(401);
  expect((await signIn(issued.login, NEXT)).status).toBe(200);
  expect((await signIn(t.students[0].login, t.students[0].password)).status).toBe(200);
});

it('адрес своей роли: чужой закрыт, без входа тоже', async () => {
  const t = await setupTeacher(['Маша Иванова']);
  const student = await login(t.students[0].login, t.students[0].password);
  expect((await change('parent', student, t.students[0].password)).status).toBe(403);
  expect((await change('student', t.cookie, 'teacher-pass-123')).status).toBe(403);
  expect((await change('parent', t.cookie, 'teacher-pass-123')).status).toBe(403);
  for (const role of ['student', 'parent'] as const) expect((await change(role, '', 'x')).status).toBe(401);
  await login(t.students[0].login, t.students[0].password);
});
