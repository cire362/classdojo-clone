import { useState } from 'react';
import type { LessonSubject, ScheduledLesson } from '../../../lib/api';
import { currentSubject, rememberSubject } from '../../../lib/subject';

/**
 * Дисциплина занятия на открытом экране и её смена. Значение держит экран, а не хранилище: уходит ровно то, что видно
 * в выборе, даже если вкладка открыта со вчерашнего дня. lessonNow — занятие, которое идёт по расписанию
 */
export function useLessonSubject(groupId: string, subjects: LessonSubject[], lessonNow: ScheduledLesson | null) {
  const lesson = lessonNow?.lesson ?? null;
  // Экран остаётся тем же при переходе в другую группу и к следующему занятию: дисциплина тогда берётся заново
  const place = `${groupId}:${lesson ?? ''}`;
  const [chosen, setChosen] = useState(() => ({ place, id: currentSubject(groupId, subjects, lessonNow) }));
  const id = chosen.place === place ? chosen.id : currentSubject(groupId, subjects, lessonNow);
  const choose = (next: string | null) => {
    setChosen({ place, id: next });
    rememberSubject(groupId, next, lesson);
  };
  return [subjects.some((s) => s.subject.id === id) ? id : null, choose] as const;
}
