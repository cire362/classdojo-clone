import type { AbsenceNote } from '@heroes/shared/attendance';
import { dbDate } from '../../platform/dates.js';
import { prisma } from '../../platform/db.js';
import { groupsOf, lockGroup } from '../access/index.js';

/**
 * Причина пропусков за дни справки или заявления. Меняются только пропуски и только в группах, доступных
 * преподавателю: отметки прежней группы после перевода остаются за её преподавателями.
 * Вызывается после teacherStudent.
 */
export async function excuseAbsences(params: {
  teacherId: string;
  studentId: string;
  groupId: string;
  from: string;
  to: string;
  note: AbsenceNote | null;
}) {
  return prisma.$transaction(async (tx) => {
    // Переотметка урока пересоздаёт строки под той же блокировкой: причина не потеряется
    await lockGroup(tx, params.groupId);
    const { count } = await tx.attendance.updateMany({
      where: {
        studentId: params.studentId,
        present: false,
        session: { date: { gte: dbDate(params.from), lte: dbDate(params.to) }, group: groupsOf(params.teacherId) },
      },
      data: { note: params.note },
    });
    return { updated: count };
  });
}
