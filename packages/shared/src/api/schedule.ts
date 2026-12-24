/** Типы ответов API: расписание занятий и звонков */
import type { LessonTime, LessonWeek } from '../schedule.js';

/** Занятие недели. Преподаватель берётся из дисциплины группы, поэтому в расписании он всегда нынешний */
export interface ScheduleSlot {
  id: string;
  /** 1 — понедельник, 7 — воскресенье */
  weekday: number;
  lesson: number;
  week: LessonWeek;
  room: string;
  subject: { id: string; name: string };
  teacher: string;
}

/** Звонки учреждения: times[0] — первое занятие; пустой список — не заданы */
export interface Bells {
  times: LessonTime[];
  /** Первая неделя сентября чётная */
  evenFirst: boolean;
}

export interface GroupSchedule extends Bells {
  slots: ScheduleSlot[];
}

export interface TeacherSlot extends ScheduleSlot {
  group: { id: string; name: string };
}

/** Занятия преподавателя во всех группах и что из сегодняшнего уже отмечено */
export interface TeacherSchedule extends Bells {
  slots: TeacherSlot[];
  markedToday: { groupId: string; lesson: number }[];
}

/** Занятие по расписанию на день */
export interface ScheduledLesson {
  lesson: number;
  subject: { id: string; name: string };
  room: string;
}
