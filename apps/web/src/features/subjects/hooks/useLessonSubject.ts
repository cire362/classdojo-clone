import { useState } from 'react';
import type { LessonSubject } from '../../../lib/api';
import { currentSubject, rememberSubject } from '../../../lib/subject';

/**
 * Дисциплина занятия на открытом экране и её смена. Значение держит экран, а не хранилище: уходит ровно то, что видно
 * в выборе, даже если вкладка открыта со вчерашнего дня
 */
export function useLessonSubject(groupId: string, subjects: LessonSubject[]) {
  const [chosen, setChosen] = useState(() => ({ groupId, id: currentSubject(groupId, subjects) }));
  // При переходе в другую группу экран остаётся тем же: берём её дисциплину
  const id = chosen.groupId === groupId ? chosen.id : currentSubject(groupId, subjects);
  const choose = (next: string | null) => {
    setChosen({ groupId, id: next });
    rememberSubject(groupId, next);
  };
  return [subjects.some((s) => s.subject.id === id) ? id : null, choose] as const;
}
