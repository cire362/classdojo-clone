import type { ChatMessage, TeacherThread, ThreadSummary } from '@heroes/shared/api';
import { scheduledAt } from '../../platform/dates.js';
import { prisma } from '../../platform/db.js';
import { HttpError, notFound } from '../../platform/errors.js';
import { cap } from '@heroes/shared/terms';
import { terms } from '../../platform/terms.js';
import { groupsOf } from '../access/index.js';
import { attachmentsOf, createBroadcast, createMessage, dropMessageFiles } from './attachments.service.js';
import { markRead, threadKey, unreadByThread, type ThreadKey } from './reads.service.js';

/**
 * Сообщения о конкретном ученике. Ветка — пара (родитель, ученик): её видят все преподаватели группы и этот родитель.
 * В колледже и вузе есть и ветка самого студента с преподавателями группы — без родителя (parentId = null).
 * Школьники в переписке не участвуют.
 */
export const MAX_MESSAGE_LENGTH = 2000;
/** Показываются последние сообщения ветки: старые из очень длинной переписки не вытесняют новые */
const MAX_THREAD_MESSAGES = 500;

/** Ветка, доступная преподавателю: ученик в его группе, родитель привязан к ученику */
export async function teacherThread(teacherId: string, studentId: string, parentId: string): Promise<Omit<TeacherThread, 'messages'>> {
  const link = await prisma.parentStudent.findFirst({
    where: { studentId, parentId, student: { group: groupsOf(teacherId) } },
    include: {
      student: { select: { name: true, group: { select: { id: true, name: true, archivedAt: true } } } },
      parent: { include: { account: { select: { login: true } } } },
    },
  });
  if (!link) throw notFound('Переписка не найдена');
  const { group } = link.student;
  return {
    studentName: link.student.name,
    group: { ...group, archivedAt: group.archivedAt?.toISOString() ?? null },
    parentLogin: link.parent.account.login,
  };
}

/** Отложенные сообщения видят только преподаватели группы; родителю и студенту они придут в своё время */
export async function threadMessages(
  studentId: string,
  parentId: string | null,
  accountId: string,
  teacherView = false,
): Promise<ChatMessage[]> {
  const now = new Date();
  const latest = await prisma.message.findMany({
    where: { studentId, parentId, ...(teacherView ? {} : { createdAt: { lte: now } }) },
    orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    take: MAX_THREAD_MESSAGES,
    include: { sender: { include: { teacher: { select: { name: true } } } } },
  });
  const messages = latest.reverse();
  const filesOf = await attachmentsOf(messages);
  await markRead(accountId, { studentId, parentId }, now);
  const studentLabel = cap(terms().student.one.nom);
  return messages.map((m) => ({
    id: m.id,
    text: m.text,
    files: filesOf(m),
    createdAt: m.createdAt.toISOString(),
    mine: m.senderId === accountId,
    // Подпись: имя преподавателя, «Студент» или «Родитель»
    author: m.sender.teacher?.name ?? (m.sender.role === 'STUDENT' ? studentLabel : 'Родитель'),
    fromParent: m.sender.role === 'PARENT',
    scheduled: m.createdAt > now,
  }));
}

export async function sendMessage(studentId: string, parentId: string | null, senderId: string, text: string, files: File[] = []) {
  await createMessage({ studentId, parentId, senderId, text }, files);
  return threadMessages(studentId, parentId, senderId);
}

/** Сообщение преподавателя: сразу или в выбранное время */
export async function sendTeacherMessage(
  studentId: string,
  parentId: string | null,
  senderId: string,
  message: { text: string; sendAt?: string; files?: File[] },
) {
  const at = message.sendAt ? scheduledAt(message.sendAt) : undefined;
  await createMessage({ studentId, parentId, senderId, text: message.text, ...(at ? { createdAt: at } : {}) }, message.files);
  return threadMessages(studentId, parentId, senderId, true);
}

/** Отменить можно только своё сообщение и только пока оно не ушло */
export async function cancelMessage(studentId: string, parentId: string | null, messageId: string, accountId: string) {
  const where = { id: messageId, studentId, parentId, senderId: accountId, createdAt: { gt: new Date() } };
  const message = await prisma.message.findFirst({ where, select: { broadcastId: true } });
  const { count } = await prisma.message.deleteMany({ where });
  if (!message || !count) throw notFound('Сообщение уже отправлено');
  await dropMessageFiles(message.broadcastId);
  return threadMessages(studentId, parentId, accountId, true);
}

/**
 * Рассылка: у каждого родителя сообщение в его обычной ветке, ответ придёт туда же.
 * Родитель двоих детей группы получает его один раз: в ветке первого ребёнка.
 */
export async function broadcastMessage(groupId: string, senderId: string, message: { text: string; sendAt?: string; files?: File[] }) {
  const { text, sendAt, files } = message;
  const at = sendAt ? scheduledAt(sendAt) : undefined;
  const links = await prisma.parentStudent.findMany({
    where: { student: { groupId } },
    orderBy: { student: { name: 'asc' } },
    select: { parentId: true, studentId: true },
  });
  const byParent = new Map(links.map((l) => [l.parentId, l]).reverse() as [string, (typeof links)[number]][]);
  if (!byParent.size) throw new HttpError(400, 'В группе пока нет родителей с входом');
  await createBroadcast(groupId, [...byParent.values()], senderId, text, at, files);
  return { sent: byParent.size };
}

/** Ветки для преподавателя: все переписки по ученикам его групп, новые сверху */
export async function teacherThreads(teacherId: string, accountId: string): Promise<ThreadSummary[]> {
  const now = new Date();
  const students = await prisma.student.findMany({ where: { group: groupsOf(teacherId) }, select: { id: true } });
  // Последнее сообщение каждой ветки. Не distinct из Prisma: он отбирает строки в памяти и загрузил бы всю переписку
  const latest = await prisma.$queryRaw<{ id: string }[]>`
    SELECT DISTINCT ON ("studentId", "parentId") id
    FROM "Message"
    WHERE "studentId" = ANY(${students.map((s) => s.id)}::text[]) AND "createdAt" <= ${now}
    ORDER BY "studentId", "parentId", "createdAt" DESC, id DESC`;
  const last = await prisma.message.findMany({
    where: { id: { in: latest.map((m) => m.id) } },
    select: {
      studentId: true, parentId: true, text: true, createdAt: true,
      student: { select: { name: true, group: { select: { name: true } }, parents: { select: { parentId: true } } } },
      parent: { select: { account: { select: { login: true } } } },
    },
  });
  // Родителя уже отвязали — переписка скрыта
  const shown = last.filter((m) => !m.parentId || m.student.parents.some((p) => p.parentId === m.parentId));
  const unread = await unreadByThread(accountId, shown, now);
  return shown
    .sort((a, b) => +b.createdAt - +a.createdAt)
    .map((m) => ({
      studentId: m.studentId,
      parentId: m.parentId,
      studentName: m.student.name,
      groupName: m.student.group.name,
      parentLogin: m.parent?.account.login ?? null,
      lastText: m.text || 'Вложение',
      lastAt: m.createdAt.toISOString(),
      unread: unread.get(threadKey(m)) ?? 0,
    }));
}
