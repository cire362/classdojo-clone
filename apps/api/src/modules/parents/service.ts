import { levelForPoints, normalizeHero } from '@heroes/shared';
import type { ParentAccess, ParentChild, ParentCredentials } from '@heroes/shared/api';
import type { Prisma } from '../../generated/prisma/client';
import { LONG_TRANSACTION, prisma } from '../../platform/db.js';
import { generatePassword, hashPassword, loginBase, pickLogin, withPickedLogins } from '../../platform/credentials.js';
import { HttpError, notFound } from '../../platform/errors.js';
import { groupsOf, lockStudent } from '../access/index.js';
import { unreadPosts } from '../feed/index.js';
import { unreadMessages } from '../messages/index.js';
import { earnedByStudent } from '../points/index.js';
import { terms } from '../../platform/terms.js';

/**
 * Родители. Аккаунты создаёт преподаватель (регистрации нет), как и для учеников.
 * Один родительский вход может быть привязан к нескольким детям; родитель видит только их.
 */
export const MAX_STUDENT_PARENTS = 4;
export const MAX_PARENT_CHILDREN = 10;
export const tooManyParents = () =>
  `У ${terms().student.one.gen} может быть не больше ${MAX_STUDENT_PARENTS} родительских входов`;
export const TOO_MANY_CHILDREN = `К одному родителю можно привязать не больше ${MAX_PARENT_CHILDREN} детей`;

/** «Маша Иванова» → parent.masha.i (при совпадении parent.masha.i2 …) */
export async function freeParentLogins(names: string[]): Promise<string[]> {
  const bases = names.map((n) => `parent.${loginBase(n)}`);
  const rows = await prisma.account.findMany({
    where: { OR: [...new Set(bases)].map((b) => ({ login: { startsWith: b } })) },
    select: { login: true },
  });
  const taken = new Set(rows.map((r) => r.login));
  return bases.map((b) => {
    const login = pickLogin(b, taken);
    taken.add(login);
    return login;
  });
}

const createParents = (students: { id: string; name: string }[]) => withPickedLogins(() => insertParents(students));

/** Предел проверяется под блокировкой ученика: два преподавателя сразу его не обойдут */
async function ensureRoom(tx: Prisma.TransactionClient, studentId: string) {
  await lockStudent(tx, studentId);
  if ((await tx.parentStudent.count({ where: { studentId } })) >= MAX_STUDENT_PARENTS) throw new HttpError(400, tooManyParents());
}

async function insertParents(students: { id: string; name: string }[]): Promise<ParentCredentials[]> {
  const logins = await freeParentLogins(students.map((s) => s.name));
  const prepared = await Promise.all(
    students.map(async (s, i) => {
      const password = generatePassword();
      return { student: s, login: logins[i], password, passwordHash: await hashPassword(password) };
    }),
  );
  const created = await prisma.$transaction(async (tx) => {
    const parents = [];
    for (const p of prepared) {
      await ensureRoom(tx, p.student.id);
      parents.push(await tx.parent.create({
        data: {
          account: { create: { login: p.login, passwordHash: p.passwordHash, role: 'PARENT' } },
          children: { create: { studentId: p.student.id } },
        },
      }));
    }
    return parents;
  }, LONG_TRANSACTION);
  return created.map((parent, i) => ({
    parentId: parent.id,
    studentId: prepared[i].student.id,
    studentName: prepared[i].student.name,
    login: prepared[i].login,
    password: prepared[i].password,
  }));
}

/** Вход родителя для одного ученика: не больше четырёх на ученика */
export async function issueParent(student: { id: string; name: string }): Promise<ParentCredentials> {
  const [credentials] = await createParents([student]);
  return credentials;
}

/** Доступ родителям всех учеников группы, у кого его ещё нет, — для листа на родительское собрание */
export async function issueGroupParents(groupId: string): Promise<ParentCredentials[]> {
  const students = await prisma.student.findMany({
    where: { groupId, parents: { none: {} } },
    orderBy: { name: 'asc' },
    select: { id: true, name: true },
  });
  return createParents(students);
}

export async function studentParents(studentId: string): Promise<ParentAccess[]> {
  const links = await prisma.parentStudent.findMany({
    where: { studentId },
    orderBy: { createdAt: 'asc' },
    include: {
      parent: {
        include: {
          account: { select: { login: true } },
          children: { include: { student: { select: { id: true, name: true } } } },
        },
      },
    },
  });
  return links.map(({ parent }) => ({
    id: parent.id,
    login: parent.account.login,
    // Остальные дети этого родителя (братья и сёстры), чтобы преподаватель видел общий вход
    otherChildren: parent.children.filter((ch) => ch.studentId !== studentId).map((ch) => ch.student),
  }));
}

/**
 * Родитель, которого видит преподаватель: привязан хотя бы к одному его ученику.
 * Чужие родители выглядят как несуществующие (404), как и чужие ученики.
 */
async function teacherParent(teacherId: string, where: { id: string } | { login: string }) {
  const parent = await prisma.parent.findFirst({
    where: {
      ...('id' in where ? { id: where.id } : { account: { login: where.login } }),
      children: { some: { student: { group: groupsOf(teacherId) } } },
    },
    include: { account: true },
  });
  if (!parent) throw notFound('Родитель не найден');
  return parent;
}

/** Привязать уже выданный родительский вход ещё к одному ребёнку (брат или сестра) */
export async function linkParent(teacherId: string, studentId: string, login: string) {
  const parent = await teacherParent(teacherId, { login: login.trim().toLowerCase() });
  await prisma.$transaction(async (tx) => {
    await lockStudent(tx, studentId);
    const exists = await tx.parentStudent.findUnique({ where: { parentId_studentId: { parentId: parent.id, studentId } } });
    if (exists) throw new HttpError(409, `Этот родитель уже привязан к ${terms().student.one.dat}`);
    await ensureRoom(tx, studentId);
    const count = await tx.parentStudent.count({ where: { parentId: parent.id } });
    if (count >= MAX_PARENT_CHILDREN) throw new HttpError(400, TOO_MANY_CHILDREN);
    await tx.parentStudent.create({ data: { parentId: parent.id, studentId } });
  });
}

/** Отвязать родителя от ученика. Если детей у родителя не осталось — его вход удаляется */
export async function unlinkParent(teacherId: string, studentId: string, parentId: string) {
  await teacherParent(teacherId, { id: parentId });
  const { count } = await prisma.parentStudent.deleteMany({ where: { parentId, studentId } });
  if (!count) throw notFound(`Родитель не привязан к ${terms().student.one.dat}`);
  const left = await prisma.parentStudent.count({ where: { parentId } });
  if (!left) await deleteOrphanParents();
}

/** Удаляет входы родителей, у которых не осталось детей (после удаления учеников или группы) */
export function deleteOrphanParents(db: Prisma.TransactionClient = prisma) {
  return db.account.deleteMany({ where: { role: 'PARENT', parent: { children: { none: {} } } } });
}

/** Новый пароль родителю; все его сессии завершаются */
export async function resetParentPassword(teacherId: string, parentId: string, studentId: string): Promise<ParentCredentials> {
  const parent = await teacherParent(teacherId, { id: parentId });
  const student = await prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { id: true, name: true } });
  const password = generatePassword();
  await prisma.$transaction([
    prisma.account.update({ where: { id: parent.accountId }, data: { passwordHash: await hashPassword(password) } }),
    prisma.session.deleteMany({ where: { accountId: parent.accountId } }),
  ]);
  return { parentId, studentId: student.id, studentName: student.name, login: parent.account.login, password };
}

/** Дети родителя для его кабинета, со значками новых сообщений и записей в ленте */
export async function parentChildren(parentId: string, accountId: string): Promise<ParentChild[]> {
  const links = await prisma.parentStudent.findMany({
    where: { parentId },
    include: {
      student: {
        include: {
          hero: true,
          group: { select: { name: true, heroes: true } },
        },
      },
    },
    orderBy: { student: { name: 'asc' } },
  });
  const earned = await earnedByStudent(links.map((l) => l.studentId));
  return Promise.all(
    links.map(async ({ student: s }) => ({
      id: s.id,
      name: s.name,
      groupId: s.groupId,
      groupName: s.group.name,
      hero: { name: s.hero?.name ?? '', parts: normalizeHero(s.hero?.parts) },
      level: levelForPoints(earned.get(s.id) ?? 0).level,
      heroes: s.group.heroes,
      unread: {
        messages: await unreadMessages(accountId, [{ studentId: s.id, parentId }]),
        feed: await unreadPosts(accountId, [s.groupId]),
      },
    })),
  );
}
