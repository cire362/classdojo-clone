import { ATTENDANCE_NOTES } from '@heroes/shared/attendance';
import { LESSONS_PER_DAY } from '@heroes/shared/schedule';
import { z } from 'zod';
import { isDateKey } from '../../platform/dates.js';

const id = z.string().min(1).max(64);

export const day = z.string().refine(isDateKey, 'Дата в формате ГГГГ-ММ-ДД');
export const lessonNumber = z.coerce.number().int().min(1).max(LESSONS_PER_DAY);

/** Общее у отметки группы и потока: день, номер занятия, кто пришёл, опоздания и причины пропусков */
export const AttendanceBase = z.object({
  date: day.optional(),
  lesson: lessonNumber.default(1),
  presentStudentIds: z.array(id).max(1000),
  notes: z.record(id, z.enum(ATTENDANCE_NOTES)).optional(),
});
