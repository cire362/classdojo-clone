import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { purgeUnreachableMaterials } from '../src/modules/materials/index.js';
import { purgeDeletedFiles } from '../src/modules/files/index.js';
import { cleanupSessions, sha256 } from '../src/platform/auth.js';
import { isDateKey } from '../src/platform/dates.js';
import { prisma } from '../src/platform/db.js';
import { putBytes, readBytes, sizeOf } from '../src/platform/storage.js';
import { call, setupTeacher } from './helpers.js';

const enter = (login: string, password: string, headers: Record<string, string> = {}) =>
  call('POST', '/api/auth/login', { body: { login, password }, headers });

it('слишком большой JSON отклоняется до чтения в память; на входе предел меньше', async () => {
  const t = await setupTeacher();
  const text = (kb: number) => 'x'.repeat(kb * 1024);
  expect((await enter('masha', text(100))).status).toBe(413);
  const big = await call('POST', `/api/teacher/groups/${t.group.id}/students`, { cookie: t.cookie, body: { names: [text(1100)] } });
  expect(big).toMatchObject({ status: 413, body: { error: 'Слишком большой запрос' } });
});

it('перебор одного пароля по разным логинам упирается в общий лимит адреса, удачный вход попытку возвращает', async () => {
  const t = await setupTeacher(['Маша Иванова']);
  const ip = `10.1.${Math.floor(Math.random() * 250)}.7`;
  const key = sha256(`login|${ip}`);
  const [masha] = t.students;
  await enter('no-such-login', 'wrong', { 'x-real-ip': ip });
  await enter(masha.login, masha.password, { 'x-real-ip': ip });
  expect((await prisma.loginAttempt.findUniqueOrThrow({ where: { key } })).count).toBe(1);
  await prisma.loginAttempt.update({ where: { key }, data: { count: 300 } });
  expect((await enter(masha.login, masha.password, { 'x-real-ip': ip })).status).toBe(429);
  expect((await enter(masha.login, masha.password, { 'x-real-ip': '10.2.0.1' })).status).toBe(200);
});

it('новый вход закрывает прежний сеанс браузера, просроченные сеансы убираются', async () => {
  const t = await setupTeacher(['Маша Иванова', 'Петя Смирнов']);
  const first = await t.studentCookie(0);
  const petya = t.students[1];
  const second = await enter(petya.login, petya.password, { cookie: first });
  expect(second.headers.getSetCookie()).toHaveLength(1);
  expect((await call('GET', '/api/student/profile', { cookie: first })).status).toBe(401);

  const { accountId } = await prisma.student.findUniqueOrThrow({ where: { id: petya.id } });
  await prisma.session.create({ data: { id: randomUUID(), accountId, expiresAt: new Date(Date.now() - 1000) } });
  await cleanupSessions();
  expect(await prisma.session.count({ where: { accountId } })).toBe(1);
});

it('несуществующий день не принимается', () => {
  expect(['2026-02-28', '2028-02-29', '2026-12-31'].map(isDateKey)).toEqual([true, true, true]);
  expect(['2026-02-31', '2027-02-29', '2026-13-01', '2026-00-10', '26-01-01'].map(isDateKey)).toEqual([false, false, false, false, false]);
});

it('две записи одного файла сразу не мешают друг другу', async () => {
  const key = `test-${randomUUID()}`;
  await Promise.all(Array.from({ length: 6 }, (_, i) => putBytes(key, new Uint8Array(200_000).fill(i))));
  const bytes = await readBytes(key);
  expect(bytes).toHaveLength(200_000);
  expect(new Set(bytes).size).toBe(1);
});

it('уборка разбирает всю очередь удалённых файлов и закрытые методички удалённого преподавателя', async () => {
  const ids = Array.from({ length: 620 }, () => randomUUID());
  await prisma.deletedFile.createMany({ data: ids.map((id) => ({ id })) });
  await Promise.all([purgeDeletedFiles({ all: true }), purgeDeletedFiles()]);
  expect(await prisma.deletedFile.count({ where: { id: { in: ids } } })).toBe(0);

  const { teacher } = await setupTeacher([]);
  const material = async (shared: boolean) => {
    const fileKey = `material-${randomUUID()}`;
    await putBytes(fileKey, new Uint8Array([1, 2, 3]));
    const file = { title: 'План', name: 'план.txt', mime: 'text/plain', kind: 'text', size: 3, fileKey, shared };
    return prisma.material.create({ data: { schoolId: teacher.schoolId, teacherId: teacher.id, ...file } });
  };
  const [closed, open] = [await material(false), await material(true)];
  await purgeUnreachableMaterials();
  expect(await sizeOf(closed.fileKey)).toBe(3);
  await prisma.account.delete({ where: { id: teacher.accountId } });
  await purgeUnreachableMaterials();
  expect(await sizeOf(closed.fileKey)).toBeNull();
  expect(await sizeOf(open.fileKey)).toBe(3);
  expect(await prisma.material.findMany({ where: { id: { in: [closed.id, open.id] } } })).toMatchObject([{ id: open.id }]);
});
