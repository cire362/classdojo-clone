import { dateKey } from './hooks';

/**
 * Дисциплина занятия у группы: с ней уходят баллы, отметка и новое задание. Выбор преподавателя запоминается в браузере
 * вместе с днём, пустая дисциплина — осознанное «Без дисциплины»
 */
const key = (groupId: string) => `heroes:subject:${groupId}`;

function storedChoice(groupId: string): { day: string; id: string } | null {
  try {
    const value = localStorage.getItem(key(groupId));
    if (value === null) return null;
    // Прежняя запись — одна дисциплина без дня
    const [day, id] = value.includes(':') ? value.split(':') : ['', value];
    return { day, id };
  } catch {
    return null;
  }
}

/**
 * Преподавателю единственной дисциплины группы подставляется она, а другой выбор (замена, классный час) действует до конца
 * дня: иначе он незаметно остался бы на все следующие занятия. Кто ведёт несколько или ни одной, видит свой последний выбор.
 * Дисциплина, которую убрали из группы, перестаёт выбираться
 */
export function currentSubject(groupId: string, subjects: { subject: { id: string }; mine: boolean }[]): string | null {
  const own = subjects.filter((s) => s.mine);
  const only = own.length === 1 ? own[0].subject.id : null;
  const choice = storedChoice(groupId);
  const known = choice && (!choice.id || subjects.some((s) => s.subject.id === choice.id));
  return known && (!only || choice.day === dateKey()) ? choice.id || null : only;
}

export function rememberSubject(groupId: string, subjectId: string | null) {
  try {
    localStorage.setItem(key(groupId), `${dateKey()}:${subjectId ?? ''}`);
  } catch {
    /* без хранилища выбор живёт до перезагрузки */
  }
}
