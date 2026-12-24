import type { AnswerStatus, AttentionStudent, Deadline } from '@heroes/shared/api';
import type { Prisma } from '../../generated/prisma/client.js';
import { dateKey, dbDate, dbDateKey } from '../../platform/dates.js';
import { prisma } from '../../platform/db.js';

/** Сроки сдачи: для календаря, главной ученика и списка куратора. Текст и файлы заданий сюда не попадают */

const FIELDS = { id: true, title: true, dueOn: true, subject: { select: { name: true } } } as const satisfies Prisma.AssignmentSelect;
type Row = Prisma.AssignmentGetPayload<{ select: typeof FIELDS }>;

const view = (a: Row) => ({ id: a.id, title: a.title, subject: a.subject?.name ?? null, dueOn: dbDateKey(a.dueOn!) });

const byDate = [{ dueOn: 'asc' }, { createdAt: 'asc' }] as const satisfies Prisma.AssignmentOrderByWithRelationInput[];

/** Сдавать нечего, если ответ принят или ждёт проверки */
const isOpen = (status: AnswerStatus) => status === 'NONE' || status === 'RETURNED';

/** Состояние последнего ответа: ключ «ученик|задание» */
async function answerStatuses(where: Prisma.StudentWorkWhereInput) {
  const works = await prisma.studentWork.findMany({
    where, orderBy: { createdAt: 'asc' }, select: { studentId: true, assignmentId: true, status: true },
  });
  const latest = new Map(works.map((w) => [`${w.studentId}|${w.assignmentId}`, w.status]));
  return (studentId: string, assignmentId: string): AnswerStatus => latest.get(`${studentId}|${assignmentId}`) ?? 'NONE';
}

/** Сроки группы для преподавателя: сколько уже сдали */
export async function groupDeadlines(groupId: string, dueOn: Prisma.DateTimeNullableFilter): Promise<Deadline[]> {
  const list = await prisma.assignment.findMany({
    where: { groupId, dueOn },
    orderBy: byDate,
    select: { ...FIELDS, _count: { select: { students: true } }, works: { distinct: ['studentId'], select: { studentId: true } } },
  });
  return list.map((a) => ({
    ...view(a), status: null, progress: { submitted: a.works.length, assigned: a._count.students },
  }));
}

/** Сроки заданий, выданных ученику, в том числе в прежней группе */
export async function studentDeadlines(studentId: string, where: Prisma.AssignmentWhereInput): Promise<Deadline[]> {
  const list = await prisma.assignment.findMany({
    where: { dueOn: { not: null }, ...where, students: { some: { studentId } } }, orderBy: byDate, select: FIELDS,
  });
  const statusOf = await answerStatuses({ studentId, assignmentId: { in: list.map((a) => a.id) } });
  return list.map((a) => ({ ...view(a), status: statusOf(studentId, a.id), progress: null }));
}

/**
 * Что ученику осталось сдать: сначала просроченное, затем ближайшее. В архивной группе ответов уже не ждут.
 * Новые задания увиденными не отмечает: это делает только открытый список заданий
 */
export const openDeadlines = async (studentId: string): Promise<Deadline[]> =>
  (await studentDeadlines(studentId, { group: { archivedAt: null } })).filter((d) => isOpen(d.status!));

/**
 * Просроченные задания учеников: срок прошёл, а ответа нет или его вернули. Ответ на проверке — не долг.
 * Задания архивных групп не считаются: их уже нельзя ни сдать, ни принять. Старые сверху.
 */
export async function overdueAssignments(student: Prisma.StudentWhereInput): Promise<Map<string, AttentionStudent['overdue']>> {
  const links = await prisma.assignmentStudent.findMany({
    where: { student, assignment: { dueOn: { lt: dbDate(dateKey()) }, group: { archivedAt: null } } },
    orderBy: { assignment: { dueOn: 'asc' } },
    select: { studentId: true, assignment: { select: FIELDS } },
  });
  const statusOf = await answerStatuses({ student, assignmentId: { in: [...new Set(links.map((l) => l.assignment.id))] } });
  const result = new Map<string, AttentionStudent['overdue']>();
  for (const { studentId, assignment: a } of links) {
    if (!isOpen(statusOf(studentId, a.id))) continue;
    result.set(studentId, [...(result.get(studentId) ?? []), view(a)]);
  }
  return result;
}
