/**
 * Текущая дисциплина урока у группы: запоминается в браузере преподавателя, баллы и отметка урока уходят с ней.
 * Значение проверяется по списку дисциплин группы: удалённая дисциплина просто перестаёт выбираться
 */
const key = (groupId: string) => `heroes:subject:${groupId}`;

export function currentSubject(groupId: string, allowed: { subject: { id: string } }[]): string | null {
  try {
    const id = localStorage.getItem(key(groupId));
    return id && allowed.some((s) => s.subject.id === id) ? id : null;
  } catch {
    return null;
  }
}

export function rememberSubject(groupId: string, subjectId: string | null) {
  try {
    if (subjectId) localStorage.setItem(key(groupId), subjectId);
    else localStorage.removeItem(key(groupId));
  } catch {
    /* без хранилища выбор живёт до перезагрузки */
  }
}

/**
 * Дисциплина нового задания: выбранная для занятий этой группы, а если выбора нет — единственная,
 * которую преподаватель сам ведёт в группе. Ведёт несколько или ни одной — решает он
 */
export function suggestedSubject(groupId: string, subjects: { subject: { id: string }; mine: boolean }[]): string | null {
  const own = subjects.filter((s) => s.mine);
  return currentSubject(groupId, subjects) ?? (own.length === 1 ? own[0].subject.id : null);
}
