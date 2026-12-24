import type { Attention } from '@heroes/shared/api';
import { attendanceTotals, type Mark } from '@heroes/shared/attendance';
import { ATTENTION, needsAttention } from '@heroes/shared/attention';
import type { Prisma } from '../../generated/prisma/client.js';
import { addDays, dateKey, dbDate, startOfDay } from '../../platform/dates.js';
import { prisma } from '../../platform/db.js';
import { overdueAssignments } from '../assignments/index.js';

/**
 * Ученики групп, которые часто пропускают без причины или накопили просроченные задания; самые запущенные сверху.
 * Считаются все отметки ученика за период, в том числе в прежней группе. Доступ к группам проверяет маршрут.
 */
export async function attention(group: Prisma.GroupWhereInput): Promise<Attention> {
  const to = dateKey();
  const from = dateKey(addDays(startOfDay(), 1 - ATTENTION.days));
  const [students, records, overdue] = await Promise.all([
    prisma.student.findMany({ where: { group }, select: { id: true, name: true, group: { select: { id: true, name: true } } } }),
    prisma.attendance.findMany({
      where: { student: { group }, session: { date: { gte: dbDate(from), lte: dbDate(to) } } },
      select: { studentId: true, present: true, note: true },
    }),
    overdueAssignments({ group }),
  ]);
  const marks = new Map<string, Mark[]>(students.map((s) => [s.id, []]));
  for (const r of records) marks.get(r.studentId)?.push(r);
  return {
    from,
    to,
    students: students
      .map((s) => {
        const { total, missed, unexcused } = attendanceTotals(marks.get(s.id)!);
        return { ...s, lessons: total, missed, unexcused, overdue: overdue.get(s.id) ?? [] };
      })
      .filter((s) => needsAttention({ ...s, overdue: s.overdue.length }))
      .sort((a, b) => b.unexcused + b.overdue.length - a.unexcused - a.overdue.length || a.name.localeCompare(b.name, 'ru')),
  };
}
