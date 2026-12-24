import type { AttentionStudent } from '@heroes/shared/api';
import type { Prisma } from '../../generated/prisma/client.js';
import { dateKey, dbDate, dbDateKey } from '../../platform/dates.js';
import { prisma } from '../../platform/db.js';

/**
 * Просроченные задания учеников: срок прошёл, а ответа нет или его вернули. Ответ на проверке — не долг.
 * Задания архивных групп не считаются: их уже нельзя ни сдать, ни принять. Старые сверху.
 */
export async function overdueAssignments(student: Prisma.StudentWhereInput): Promise<Map<string, AttentionStudent['overdue']>> {
  const links = await prisma.assignmentStudent.findMany({
    where: { student, assignment: { dueOn: { lt: dbDate(dateKey()) }, group: { archivedAt: null } } },
    orderBy: { assignment: { dueOn: 'asc' } },
    select: { studentId: true, assignment: { select: { id: true, title: true, dueOn: true } } },
  });
  const works = await prisma.studentWork.findMany({
    where: { student, assignmentId: { in: [...new Set(links.map((l) => l.assignment.id))] } },
    orderBy: { createdAt: 'asc' },
    select: { studentId: true, assignmentId: true, status: true },
  });
  // Решает последний ответ
  const latest = new Map(works.map((w) => [`${w.studentId}|${w.assignmentId}`, w.status]));
  const result = new Map<string, AttentionStudent['overdue']>();
  for (const { studentId, assignment: a } of links) {
    const status = latest.get(`${studentId}|${a.id}`);
    if (status && status !== 'RETURNED') continue;
    result.set(studentId, [...(result.get(studentId) ?? []), { id: a.id, title: a.title, dueOn: dbDateKey(a.dueOn!) }]);
  }
  return result;
}
