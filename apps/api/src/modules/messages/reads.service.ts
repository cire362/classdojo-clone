import { prisma } from '../../platform/db.js';

/**
 * Ветка переписки: «родитель + ученик» или ветка самого студента с преподавателями группы (parentId = null,
 * только в колледже и вузе). Прочтение веток студента хранится отдельно: у них нет родителя для ключа ThreadRead.
 */
export type ThreadKey = { studentId: string; parentId: string | null };

export const threadKey = (t: ThreadKey) => `${t.studentId}|${t.parentId ?? ''}`;

export async function markRead(accountId: string, { studentId, parentId }: ThreadKey, readAt: Date) {
  if (parentId) {
    await prisma.threadRead.upsert({
      where: { accountId_studentId_parentId: { accountId, studentId, parentId } },
      create: { accountId, studentId, parentId, readAt },
      update: { readAt },
    });
  } else {
    await prisma.studentThreadRead.upsert({
      where: { accountId_studentId: { accountId, studentId } },
      create: { accountId, studentId, readAt },
      update: { readAt },
    });
  }
}

/**
 * Новые сообщения от других участников после последнего просмотра, по веткам. Один запрос на все ветки:
 * счётчик в шапке обновляется каждую минуту, и отдельный запрос на каждого родителя заметно грузил бы базу
 */
export async function unreadByThread(accountId: string, threads: ThreadKey[], now: Date): Promise<Map<string, number>> {
  if (!threads.length) return new Map();
  const rows = await prisma.$queryRaw<(ThreadKey & { unread: number })[]>`
    SELECT m."studentId", m."parentId", COUNT(*)::int AS "unread"
    FROM "Message" m
    LEFT JOIN "ThreadRead" p ON p."accountId" = ${accountId} AND p."studentId" = m."studentId" AND p."parentId" = m."parentId"
    LEFT JOIN "StudentThreadRead" s ON m."parentId" IS NULL AND s."accountId" = ${accountId} AND s."studentId" = m."studentId"
    WHERE m."studentId" = ANY(${[...new Set(threads.map((t) => t.studentId))]}::text[])
      AND m."senderId" <> ${accountId}
      AND m."createdAt" <= ${now}
      AND m."createdAt" > COALESCE(p."readAt", s."readAt", '-infinity'::timestamp)
    GROUP BY m."studentId", m."parentId"`;
  return new Map(rows.map((r) => [threadKey(r), r.unread]));
}

/** Непрочитанные сообщения в ветках (для счётчика) */
export async function unreadMessages(accountId: string, threads: ThreadKey[]): Promise<number> {
  const unread = await unreadByThread(accountId, threads, new Date());
  return threads.reduce((sum, t) => sum + (unread.get(threadKey(t)) ?? 0), 0);
}
