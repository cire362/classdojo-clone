import { dateKey } from './hooks';

/**
 * Дисциплина занятия у группы: с ней уходят баллы, отметка и новое задание. Выбор преподавателя запоминается в браузере
 * вместе с днём и номером занятия по расписанию, пустая дисциплина — осознанное «Без дисциплины»
 */
const key = (groupId: string) => `heroes:subject:${groupId}`;

function storedChoice(groupId: string): { day: string; id: string; lesson: number | null } | null {
  try {
    const value = localStorage.getItem(key(groupId));
    if (value === null) return null;
    // Прежняя запись — одна дисциплина без дня
    const [day, id, lesson] = value.includes(':') ? value.split(':') : ['', value];
    return { day, id, lesson: Number(lesson) || null };
  } catch {
    return null;
  }
}

/**
 * По расписанию подставляется дисциплина занятия scheduled, без него — единственная дисциплина преподавателя в группе.
 * Другой выбор (замена, классный час) действует только на это занятие, а без расписания до конца дня: иначе он незаметно
 * остался бы на все следующие. Кто ведёт несколько дисциплин или ни одной, без расписания видит свой последний выбор.
 * Дисциплина, которую убрали из группы, перестаёт выбираться
 */
export function currentSubject(
  groupId: string,
  subjects: { subject: { id: string }; mine: boolean }[],
  scheduled: { lesson: number; subject: { id: string } } | null = null,
): string | null {
  const own = subjects.filter((s) => s.mine);
  const usual = scheduled?.subject.id ?? (own.length === 1 ? own[0].subject.id : null);
  const choice = storedChoice(groupId);
  if (!choice || (choice.id && !subjects.some((s) => s.subject.id === choice.id))) return usual;
  const sameLesson = !scheduled || choice.lesson === null || choice.lesson === scheduled.lesson;
  return !usual || (choice.day === dateKey() && sameLesson) ? choice.id || null : usual;
}

/** lesson — номер занятия по расписанию, для которого сделан выбор */
export function rememberSubject(groupId: string, subjectId: string | null, lesson: number | null = null) {
  try {
    localStorage.setItem(key(groupId), `${dateKey()}:${subjectId ?? ''}:${lesson ?? ''}`);
  } catch {
    /* без хранилища выбор живёт до перезагрузки */
  }
}
