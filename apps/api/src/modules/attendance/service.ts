import type { AttendanceDay, GroupDetails, ScheduledLesson } from '@heroes/shared/api';
import { noteFits, type AttendanceNote } from '@heroes/shared/attendance';
import { prisma } from '../../platform/db.js';
import { addDays, dateKey, dbDate, dbDateKey, localDayStart, startOfDay } from '../../platform/dates.js';
import { HttpError } from '../../platform/errors.js';
import { lockGroup } from '../access/index.js';
import { attendanceReason } from '../reasons/index.js';
import { dayPlan, suggestLesson } from '../schedule/index.js';
import { terms } from '../../platform/terms.js';
import { cap } from '@heroes/shared/terms';

/** Отмечать можно сегодня и задним числом, но не в будущем и не старше года */
export function checkAttendanceDate(date: string) {
  if (date > dateKey()) throw new HttpError(400, 'Нельзя отметить посещаемость в будущем');
  if (date < dateKey(addDays(startOfDay(), -366))) throw new HttpError(400, 'Можно отметить посещаемость не старше года');
}

/** «Сегодня» на экране урока — последний отмеченный сегодня урок */
export async function todayAttendance(groupId: string): Promise<GroupDetails['todayAttendance']> {
  const session = await prisma.attendanceSession.findFirst({
    where: { groupId, date: dbDate(dateKey()) },
    orderBy: { lessonNumber: 'desc' },
    include: { records: true },
  });
  if (!session) return null;
  return {
    peopleOnPhoto: session.peopleOnPhoto,
    presentStudentIds: session.records.filter((r) => r.present).map((r) => r.studentId),
  };
}

/**
 * Отметки группы за день: список уже отмеченных уроков и подробности по выбранному.
 * Если урок не указан, берётся урок преподавателя по расписанию, затем любой урок группы: он мог прийти на замену.
 * Без расписания — последний отмеченный или первый.
 */
export async function attendanceForDate(groupId: string, date: string, lesson?: number, teacherId?: string): Promise<AttendanceDay> {
  const [sessions, plan] = await Promise.all([
    prisma.attendanceSession.findMany({
      where: { groupId, date: dbDate(date) },
      orderBy: { lessonNumber: 'asc' },
      include: { subject: { select: { id: true, name: true } }, records: { select: { studentId: true, present: true, note: true } } },
    }),
    dayPlan(groupId, date, teacherId),
  ]);
  const marked = sessions.map((s) => s.lessonNumber);
  const suggest = (lessons: ScheduledLesson[]) => suggestLesson(lessons, plan.times, date, marked);
  const chosen = lesson ?? suggest(plan.own) ?? suggest(plan.all) ?? marked.at(-1) ?? 1;
  const session = sessions.find((s) => s.lessonNumber === chosen) ?? null;
  return {
    date,
    lesson: chosen,
    scheduled: plan.all,
    lessons: sessions.map((s) => ({
      lesson: s.lessonNumber,
      presentCount: s.records.filter((r) => r.present).length,
      studentsTotal: s.records.length,
      peopleOnPhoto: s.peopleOnPhoto,
    })),
    session: session && {
      subject: session.subject,
      peopleOnPhoto: session.peopleOnPhoto,
      subtractedTeacher: session.subtractedTeacher,
      presentStudentIds: session.records.filter((r) => r.present).map((r) => r.studentId),
      markedStudentIds: session.records.map((r) => r.studentId),
      notes: Object.fromEntries(session.records.flatMap((r) => (r.note ? [[r.studentId, r.note]] : []))),
    },
  };
}

/** Удаляет отметку урока вместе с баллами «Посещение» за него */
export async function deleteAttendance(groupId: string, date: string, lesson: number) {
  const session = await prisma.attendanceSession.findUnique({
    where: { groupId_date_lessonNumber: { groupId, date: dbDate(date), lessonNumber: lesson } },
  });
  if (!session) throw new HttpError(404, 'Отметка не найдена');
  // Баллы и записи удаляются каскадом
  await prisma.attendanceSession.delete({ where: { id: session.id } });
}

/**
 * Сохраняет посещаемость группы за день. Повторное сохранение за тот же день
 * перезаписывает отметку, а баллы «Посещение» пересоздаются — двойного начисления нет.
 * Без notes (старая открытая вкладка) прежние опоздания и причины остаются, если подходят к новой отметке.
 */
export async function saveAttendance(params: {
  groupId: string;
  date: string;
  lesson: number;
  presentStudentIds: string[];
  notes?: Record<string, AttendanceNote>;
  peopleOnPhoto: number | null;
  subtractedTeacher: boolean;
  /** undefined — оставить дисциплину прежней отметки, null — убрать её */
  subjectId?: string | null;
  createdById: string;
}) {
  const present = new Set(params.presentStudentIds);
  // Баллы за урок в прошлом датируются днём урока (полдень), чтобы не попасть в «сегодня»
  // и в статистику не того периода
  const pointsAt =
    params.date === dateKey()
      ? new Date()
      : new Date(localDayStart(params.date).getTime() + (11 + params.lesson) * 3600_000);

  return prisma.$transaction(async (tx) => {
    await lockGroup(tx, params.groupId);
    // Состав читается под блокировкой: ученик, переведённый в эту секунду, не останется без отметки
    const students = await tx.student.findMany({ where: { groupId: params.groupId }, select: { id: true } });
    const current = students.map((s) => s.id);
    const known = new Set(current);
    const mentioned = [...present, ...Object.keys(params.notes ?? {})];
    if (mentioned.some((id) => !known.has(id))) throw new HttpError(404, `${cap(terms().student.one.nom)} не найден в группе`);
    const goal = await tx.classGoal.findUnique({ where: { groupId: params.groupId }, select: { id: true } });
    const reason = await attendanceReason(tx, params.groupId);
    const date = dbDate(params.date);
    const session = await tx.attendanceSession.upsert({
      where: { groupId_date_lessonNumber: { groupId: params.groupId, date, lessonNumber: params.lesson } },
      create: {
        groupId: params.groupId,
        classGoalId: goal?.id ?? null,
        date,
        lessonNumber: params.lesson,
        peopleOnPhoto: params.peopleOnPhoto,
        subtractedTeacher: params.subtractedTeacher,
        studentsTotal: students.length,
        createdById: params.createdById,
        subjectId: params.subjectId ?? null,
      },
      update: {
        peopleOnPhoto: params.peopleOnPhoto,
        subtractedTeacher: params.subtractedTeacher,
        studentsTotal: students.length,
        ...(params.subjectId === undefined ? {} : { subjectId: params.subjectId }),
      },
    });
    // Переотмечается нынешний состав. Отметки и баллы тех, кто уже перешёл в другую группу, остаются за ними
    const own = { studentId: { in: current } };
    const before = await tx.attendance.findMany({
      where: { sessionId: session.id, ...own, note: { not: null } },
      select: { studentId: true, note: true },
    });
    const notes = new Map(params.notes ? Object.entries(params.notes) : before.map((r) => [r.studentId, r.note!]));
    const noteOf = (id: string) => {
      const note = notes.get(id);
      return note && noteFits(present.has(id), note) ? note : null;
    };
    await tx.attendance.deleteMany({ where: { sessionId: session.id, ...own } });
    await tx.pointEvent.deleteMany({ where: { attendanceSessionId: session.id, ...own } });
    const moved = await tx.attendance.count({ where: { sessionId: session.id } });
    if (moved) await tx.attendanceSession.update({ where: { id: session.id }, data: { studentsTotal: students.length + moved } });
    await tx.attendance.createMany({
      data: current.map((id) => ({ sessionId: session.id, studentId: id, present: present.has(id), note: noteOf(id) })),
    });
    await tx.pointEvent.createMany({
      data: [...present].map((studentId) => ({
        studentId,
        reasonId: reason.id,
        reasonName: reason.name,
        emoji: reason.emoji,
        value: reason.value,
        awardedById: params.createdById,
        attendanceSessionId: session.id,
        classGoalId: session.classGoalId,
        subjectId: session.subjectId,
        awardedGroupId: params.groupId,
        // Повторная отметка сегодняшнего урока не меняет время его вклада в уровень.
        createdAt: params.date === dateKey() ? session.createdAt : pointsAt,
      })),
    });
    return {
      id: session.id,
      date: dbDateKey(session.date),
      lesson: session.lessonNumber,
      presentCount: present.size,
      studentsTotal: students.length,
    };
  });
}
