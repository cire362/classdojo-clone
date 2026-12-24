/** Типы ответов API: посещаемость */
import type { AttendanceNote } from '../attendance.js';

export interface Detection {
  count: number;
  width: number;
  height: number;
  boxes: { x: number; y: number; w: number; h: number; score: number }[];
  elapsedMs: number;
}

export interface AttendanceDay {
  date: string;
  lesson: number;
  lessons: { lesson: number; presentCount: number; studentsTotal: number; peopleOnPhoto: number | null }[];
  session: {
    peopleOnPhoto: number | null;
    subtractedTeacher: boolean;
    presentStudentIds: string[];
    markedStudentIds: string[];
    /** Опоздания и причины пропусков: только у кого есть уточнение */
    notes: Record<string, AttendanceNote>;
  } | null;
}
