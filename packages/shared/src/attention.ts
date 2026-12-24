/**
 * Кто требует внимания куратора. Пороги объясняются на экране теми же числами.
 * Доля нужна колледжу: при 60 занятиях в месяц три пропуска — ещё не беда, а при шести — половина.
 */
export const ATTENTION = {
  /** За сколько последних дней считаются пропуски */
  days: 30,
  /** Пропусков без причины, не меньше */
  unexcused: 3,
  /** И какая это доля отмеченных занятий, не меньше */
  share: 0.1,
  /** Просроченных несданных заданий, не меньше */
  overdue: 2,
} as const;

export const oftenAbsent = (unexcused: number, lessons: number) =>
  unexcused >= ATTENTION.unexcused && unexcused >= lessons * ATTENTION.share;

export const needsAttention = (s: { unexcused: number; lessons: number; overdue: number }) =>
  oftenAbsent(s.unexcused, s.lessons) || s.overdue >= ATTENTION.overdue;
