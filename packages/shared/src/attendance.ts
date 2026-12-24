/** Посещаемость: уточнения к отметке и подсчёт. Одинаково на экранах, в PDF и в Excel */

export const ATTENDANCE_NOTES = ['LATE', 'SICK', 'EXCUSED'] as const;
/** LATE — опоздал (присутствовал), SICK и EXCUSED — причина пропуска */
export type AttendanceNote = (typeof ATTENDANCE_NOTES)[number];

export const ABSENCE_NOTES = ['SICK', 'EXCUSED'] as const;
export type AbsenceNote = (typeof ABSENCE_NOTES)[number];

/** Пропуск без уточнения — пропуск без причины */
export const ABSENCE_LABELS: Record<AbsenceNote | 'NONE', string> = {
  NONE: 'Без причины',
  SICK: 'Болезнь',
  EXCUSED: 'Уважительная причина',
};

export interface Mark {
  present: boolean;
  note: AttendanceNote | null;
}

/** Опоздать может только пришедший, а причина бывает только у пропуска */
export const noteFits = (present: boolean, note: AttendanceNote) => present === (note === 'LATE');

export function markTitle({ present, note }: Mark): string {
  if (present) return note === 'LATE' ? 'Опоздание' : 'Посещение';
  return note === 'SICK' || note === 'EXCUSED' ? ABSENCE_LABELS[note] : 'Пропуск без причины';
}

/** Опоздание входит в посещения, болезнь и уважительная причина — в пропуски */
export interface AttendanceTotals {
  total: number;
  attended: number;
  late: number;
  missed: number;
  sick: number;
  excused: number;
  unexcused: number;
}

export function attendanceTotals(marks: Mark[]): AttendanceTotals {
  const count = (note: AttendanceNote) => marks.filter((m) => m.note === note).length;
  const attended = marks.filter((m) => m.present).length;
  const [late, sick, excused] = ATTENDANCE_NOTES.map(count) as [number, number, number];
  const missed = marks.length - attended;
  return { total: marks.length, attended, late, missed, sick, excused, unexcused: missed - sick - excused };
}

/** Отметка одним значением: так её выбирают в списке. Порядок — как в списке выбора */
export const MARK_STATUSES = ['PRESENT', 'LATE', 'ABSENT', 'SICK', 'EXCUSED'] as const;
export type MarkStatus = (typeof MARK_STATUSES)[number];

export const statusOf = ({ present, note }: Mark): MarkStatus => note ?? (present ? 'PRESENT' : 'ABSENT');
export const isPresent = (status: MarkStatus) => status === 'PRESENT' || status === 'LATE';
export const noteOf = (status: MarkStatus): AttendanceNote | null => (status === 'PRESENT' || status === 'ABSENT' ? null : status);
