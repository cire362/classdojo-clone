import type { CalendarMonth, ClassEvent } from '@heroes/shared/api';
import type { Prisma } from '../../generated/prisma/client';
import { addDays, dbDate, dbDateKey, localDayStart } from '../../platform/dates.js';
import { prisma } from '../../platform/db.js';
import { HttpError, notFound } from '../../platform/errors.js';
import { groupDeadlines, studentDeadlines } from '../assignments/index.js';
import { dropScheduledPost, schedulePost } from '../feed/index.js';

export type EventData = Pick<ClassEvent, 'title' | 'description' | 'date' | 'time' | 'remindDays'>;

/** Напоминание приходит утром, чтобы его увидели до школы */
const REMINDER_HOUR = 8;

type EventRow = Omit<ClassEvent, 'date'> & { date: Date };

const view = (e: EventRow): ClassEvent => ({
  id: e.id,
  title: e.title,
  description: e.description,
  date: dbDateKey(e.date),
  time: e.time,
  remindDays: e.remindDays,
});

/** Месяц «ГГГГ-ММ»: неправильный не должен тихо показать пустой календарь */
function monthRange(month: string) {
  const [year, number] = month.split('-').map(Number);
  if (number < 1 || number > 12) throw new HttpError(400, 'Месяц в формате ГГГГ-ММ');
  return { gte: dbDate(`${month}-01`), lt: new Date(Date.UTC(year, number, 1)) };
}

async function groupEvents(groupId: string, date: ReturnType<typeof monthRange>): Promise<ClassEvent[]> {
  const events = await prisma.classEvent.findMany({
    where: { groupId, date },
    orderBy: [{ date: 'asc' }, { time: { sort: 'asc', nulls: 'first' } }, { createdAt: 'asc' }],
  });
  return events.map(view);
}

/** Месяц группы для преподавателя: события и сроки всех заданий */
export async function groupMonth(groupId: string, month: string): Promise<CalendarMonth> {
  const range = monthRange(month);
  const [events, deadlines] = await Promise.all([groupEvents(groupId, range), groupDeadlines(groupId, range)]);
  return { events, deadlines };
}

/** Месяц ученика: события его группы и сроки выданных ему заданий */
export async function studentMonth(studentId: string, month: string): Promise<CalendarMonth> {
  const range = monthRange(month);
  const { groupId } = await prisma.student.findUniqueOrThrow({ where: { id: studentId }, select: { groupId: true } });
  const [events, deadlines] = await Promise.all([groupEvents(groupId, range), studentDeadlines(studentId, { dueOn: range })]);
  return { events, deadlines };
}

function reminderText(data: EventData) {
  const [year, month, day] = data.date.split('-').map(Number);
  const date = new Date(year, month - 1, day).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', weekday: 'long' });
  return `Напоминание: ${data.title}, ${date}${data.time ? ` в ${data.time}` : ''}.`;
}

/** Срок уже прошёл — напоминать незачем: запись вышла бы сразу и задним числом */
async function reminderPost(tx: Prisma.TransactionClient, groupId: string, teacherId: string, data: EventData) {
  if (data.remindDays === null) return null;
  const at = addDays(localDayStart(data.date), -data.remindDays);
  at.setHours(REMINDER_HOUR);
  return at > new Date() ? schedulePost(tx, groupId, teacherId, reminderText(data), at) : null;
}

export async function createEvent(groupId: string, teacherId: string, data: EventData): Promise<ClassEvent> {
  // Событие и напоминание появляются вместе: напоминание без события нельзя было бы ни увидеть, ни отменить
  return prisma.$transaction(async (tx) => {
    const reminderPostId = await reminderPost(tx, groupId, teacherId, data);
    return view(await tx.classEvent.create({ data: { ...data, groupId, date: dbDate(data.date), reminderPostId } }));
  });
}

/** Событие для правки или удаления, уже без прежнего напоминания. Блокировка: две правки сразу оставили бы два напоминания */
async function openEvent(tx: Prisma.TransactionClient, groupId: string, eventId: string) {
  await tx.$queryRaw`SELECT id FROM "ClassEvent" WHERE id = ${eventId} FOR UPDATE`;
  const event = await tx.classEvent.findFirst({ where: { id: eventId, groupId } });
  if (!event) throw notFound('Событие не найдено');
  if (event.reminderPostId) await dropScheduledPost(tx, event.reminderPostId);
}

/** Изменённое событие получает новое напоминание: прежнее содержало бы старую дату */
export async function updateEvent(groupId: string, eventId: string, teacherId: string, data: EventData): Promise<ClassEvent> {
  return prisma.$transaction(async (tx) => {
    await openEvent(tx, groupId, eventId);
    const reminderPostId = await reminderPost(tx, groupId, teacherId, data);
    return view(await tx.classEvent.update({ where: { id: eventId }, data: { ...data, date: dbDate(data.date), reminderPostId } }));
  });
}

export async function deleteEvent(groupId: string, eventId: string) {
  await prisma.$transaction(async (tx) => {
    await openEvent(tx, groupId, eventId);
    await tx.classEvent.delete({ where: { id: eventId } });
  });
}
