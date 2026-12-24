import type { Bells, GroupSchedule, ScheduledLesson, ScheduleSlot, TeacherSchedule } from '@heroes/shared/api';
import { lessonNow, lessonsOn, lessonToMark, type LessonTime, type LessonWeek } from '@heroes/shared/schedule';
import type { Prisma } from '../../generated/prisma/client';
import { dateKey, dbDate } from '../../platform/dates.js';
import { prisma } from '../../platform/db.js';
import { HttpError, notFound } from '../../platform/errors.js';
import { groupsOf, lockGroup } from '../access/index.js';

export interface SlotData {
  weekday: number;
  lesson: number;
  week: LessonWeek;
  subjectId: string;
  room: string;
}

const BELLS = { select: { lessonTimes: true, evenWeekFirst: true } } as const;
const LINK = {
  subject: { select: { id: true, name: true } },
  teacher: { select: { id: true, name: true } },
  schedule: { select: { id: true, weekday: true, lessonNumber: true, week: true, room: true } },
} as const;

type SubjectRow = {
  subject: { id: string; name: string };
  teacher: { id: string; name: string };
  schedule: { id: string; weekday: number; lessonNumber: number; week: LessonWeek; room: string }[];
};

/** Звонки проверены при записи (schemas.ts), в базе они лежат как есть */
const bellsView = (school: { lessonTimes: Prisma.JsonValue; evenWeekFirst: boolean }): Bells => ({
  times: school.lessonTimes as unknown as LessonTime[],
  evenFirst: school.evenWeekFirst,
});

const slotsOf = ({ subject, teacher, schedule }: SubjectRow): ScheduleSlot[] =>
  schedule.map(({ lessonNumber, ...slot }) => ({ ...slot, lesson: lessonNumber, subject, teacher: teacher.name }));

const byTime = (a: ScheduleSlot, b: ScheduleSlot) =>
  a.weekday - b.weekday || a.lesson - b.lesson || (a.week === 'EVEN' ? 1 : 0) - (b.week === 'EVEN' ? 1 : 0);

const scheduled = ({ lesson, subject, room }: ScheduleSlot): ScheduledLesson => ({ lesson, subject, room });

/** Минуты от полуночи по времени учреждения: часовой пояс общий у всей установки */
function minutesNow() {
  const now = new Date();
  return now.getHours() * 60 + now.getMinutes();
}

async function loadGroup(groupId: string) {
  const group = await prisma.group.findUniqueOrThrow({
    where: { id: groupId },
    select: { archivedAt: true, teacher: { select: { school: BELLS } }, subjects: { select: LINK } },
  });
  return { bells: bellsView(group.teacher.school), subjects: group.subjects, archived: !!group.archivedAt };
}

export async function groupSchedule(groupId: string): Promise<GroupSchedule> {
  const { bells, subjects } = await loadGroup(groupId);
  return { ...bells, slots: subjects.flatMap(slotsOf).sort(byTime) };
}

/** Расписание группы студента; архивная группа уже не учится */
export async function studentSchedule(studentId: string): Promise<GroupSchedule> {
  const { groupId } = await prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { groupId: true } });
  const { bells, subjects, archived } = await loadGroup(groupId);
  return { ...bells, slots: archived ? [] : subjects.flatMap(slotsOf).sort(byTime) };
}

/** Занятия преподавателя во всех действующих группах */
export async function teacherSchedule(teacherId: string): Promise<TeacherSchedule> {
  const teacher = await prisma.teacher.findUniqueOrThrow({
    where: { id: teacherId },
    select: {
      school: BELLS,
      subjects: {
        where: { group: { archivedAt: null, ...groupsOf(teacherId) } },
        select: { ...LINK, group: { select: { id: true, name: true } } },
      },
    },
  });
  const slots = teacher.subjects.flatMap((s) => slotsOf(s).map((slot) => ({ ...slot, group: s.group })));
  const marks = await prisma.attendanceSession.findMany({
    where: { groupId: { in: [...new Set(slots.map((s) => s.group.id))] }, date: dbDate(dateKey()) },
    select: { groupId: true, lessonNumber: true },
  });
  return {
    ...bellsView(teacher.school),
    slots: slots.sort((a, b) => byTime(a, b) || a.group.name.localeCompare(b.group.name, 'ru')),
    markedToday: marks.map((m) => ({ groupId: m.groupId, lesson: m.lessonNumber })),
  };
}

/**
 * Занятия группы в этот день и те, что относятся к преподавателю. Своих дисциплин в группе нет — он её куратор
 * и отмечает любые
 */
export async function dayPlan(groupId: string, date: string, teacherId?: string) {
  const { bells, subjects, archived } = await loadGroup(groupId);
  const lessons = (rows: SubjectRow[]) => (archived ? [] : lessonsOn(rows.flatMap(slotsOf), date, bells.evenFirst).map(scheduled));
  const own = subjects.filter((s) => s.teacher.id === teacherId);
  const all = lessons(subjects);
  return { times: bells.times, all, own: own.length ? lessons(own) : all };
}

/** Номер занятия, которое сейчас отмечают; marked — уже отмеченные в этот день */
export function suggestLesson(lessons: ScheduledLesson[], times: LessonTime[], date: string, marked: number[]): number | null {
  return lessonToMark(lessons.map((l) => l.lesson), times, date === dateKey() ? minutesNow() : null, marked);
}

/** Занятие преподавателя, которое сейчас идёт в группе */
export async function groupLessonNow(groupId: string, teacherId: string): Promise<ScheduledLesson | null> {
  const today = dateKey();
  const [plan, marks] = await Promise.all([
    dayPlan(groupId, today, teacherId),
    prisma.attendanceSession.findMany({ where: { groupId, date: dbDate(today) }, select: { lessonNumber: true } }),
  ]);
  const lesson = lessonNow(plan.own.map((l) => l.lesson), plan.times, minutesNow(), marks.map((m) => m.lessonNumber));
  return plan.own.find((l) => l.lesson === lesson) ?? null;
}

/** Новое занятие или правка прежнего (slotId). В одно время у группы одно занятие: у отметки посещаемости тоже один номер */
export async function saveSlot(groupId: string, data: SlotData, slotId?: string): Promise<GroupSchedule> {
  await prisma.$transaction(async (tx) => {
    await lockGroup(tx, groupId);
    const { subjectId, weekday, lesson: lessonNumber, week, room } = data;
    if (!(await tx.groupSubject.count({ where: { groupId, subjectId } }))) throw notFound('Дисциплина не ведётся в этой группе');
    if (slotId && !(await tx.scheduleSlot.count({ where: { id: slotId, groupId } }))) throw notFound('В расписании этого уже нет');
    const busy = await tx.scheduleSlot.findFirst({
      where: {
        groupId, weekday, lessonNumber,
        ...(slotId ? { id: { not: slotId } } : {}),
        ...(week === 'EVERY' ? {} : { week: { in: ['EVERY', week] } }),
      },
      select: { groupSubject: { select: { subject: { select: { name: true } } } } },
    });
    if (busy) throw new HttpError(409, `Это время уже занято: ${busy.groupSubject.subject.name}`);
    const fields = { groupId, subjectId, weekday, lessonNumber, week, room };
    if (slotId) await tx.scheduleSlot.update({ where: { id: slotId }, data: fields });
    else await tx.scheduleSlot.create({ data: fields });
  });
  return groupSchedule(groupId);
}

export async function removeSlot(groupId: string, slotId: string): Promise<GroupSchedule> {
  const { count } = await prisma.scheduleSlot.deleteMany({ where: { id: slotId, groupId } });
  if (!count) throw notFound('В расписании этого уже нет');
  return groupSchedule(groupId);
}

/** Новый семестр начинают с чистого листа: иначе прошлые занятия пришлось бы удалять по одному */
export async function clearSchedule(groupId: string): Promise<GroupSchedule> {
  await prisma.scheduleSlot.deleteMany({ where: { groupId } });
  return groupSchedule(groupId);
}

export async function schoolBells(schoolId: string): Promise<Bells> {
  return bellsView(await prisma.school.findUniqueOrThrow({ where: { id: schoolId }, ...BELLS }));
}

export async function saveBells(schoolId: string, { times, evenFirst }: Bells): Promise<Bells> {
  const data = { lessonTimes: times as unknown as Prisma.InputJsonValue, evenWeekFirst: evenFirst };
  return bellsView(await prisma.school.update({ where: { id: schoolId }, data, ...BELLS }));
}
