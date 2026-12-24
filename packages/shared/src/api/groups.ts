/** Типы ответов API: группы, урок и команды */
import type { HeroParts } from '../hero/catalog.js';
import type { Deadline } from './assignments.js';
import type { Hero } from './profile.js';
import type { ScheduledLesson } from './schedule.js';

export interface GroupListItem {
  id: string;
  name: string;
  subtractTeacher: boolean;
  studentsCount: number;
  archivedAt: string | null;
  previewHeroes: HeroParts[];
  /** Создатель группы; соавтор не может её удалить, архивировать и переименовать */
  isOwner: boolean;
  /** Другие преподаватели группы */
  colleagues: string[];
}

export interface GroupTeacher {
  id: string;
  name: string;
  login: string;
  isMe: boolean;
}

export interface GroupTeachers {
  owner: GroupTeacher;
  coTeachers: GroupTeacher[];
}

export interface Reason {
  id: string;
  name: string;
  emoji: string;
  value: number;
  countsForHelpBadge?: boolean;
  /** Общая причина школы: в группе её нельзя изменить или удалить */
  school?: boolean;
}

export interface CardSummary {
  todayEarned: number;
  totalEarned: number;
  level: number;
}

export interface LessonStudent extends CardSummary {
  id: string;
  name: string;
  login: string;
  hero: Hero;
  /** Сколько родительских входов выдано */
  parentsCount: number;
  teamId: string | null;
  /** Фото ученика не публикуются в ленте */
  noPhotos: boolean;
}

export interface Team {
  id: string;
  name: string;
  color: string;
}

export interface ClassGoal {
  id: string;
  title: string;
  target: number;
  earned: number;
  reached: boolean;
  createdAt: string;
}

/** Событие календаря: дата «ГГГГ-ММ-ДД», время «ЧЧ:ММ» или null на весь день */
export interface ClassEvent {
  id: string;
  title: string;
  description: string;
  date: string;
  time: string | null;
  remindDays: number | null;
}

/** Месяц календаря: события преподавателя и сроки сдачи заданий — у преподавателя всех, у ученика и родителя выданных ему */
export interface CalendarMonth {
  events: ClassEvent[];
  deadlines: Deadline[];
}

/** План урока: шаги по порядку и номер текущего, с нуля */
export interface LessonPlan {
  steps: string[];
  current: number;
}

export interface GroupDetails {
  classGoal: ClassGoal | null;
  /** Дисциплины группы и их преподаватели */
  subjects: LessonSubject[];
  /** Занятие этого преподавателя, которое сейчас идёт по расписанию; null — сегодня его нет */
  lessonNow: ScheduledLesson | null;
  plan: LessonPlan;
  group: {
    id: string;
    name: string;
    subtractTeacher: boolean;
    feedComments: boolean;
    /** Входы родителей в группе: в колледже и вузе по умолчанию выключены */
    parentsEnabled: boolean;
    /** Герои, питомцы, уровни и магазин наград */
    heroes: boolean;
    archivedAt: string | null;
    isOwner: boolean;
    /** Когда удалятся фото и файлы архивной группы; у действующей null */
    filesExpireAt: string | null;
    /** Сколько дней файлы хранятся после переноса в архив */
    filesKeptDays: number;
  };
  students: LessonStudent[];
  reasons: Reason[];
  teams: Team[];
  /** Запросы наград, ждущие ответа */
  pendingRewards: number;
  /** Работы учеников, ждущие проверки */
  pendingWorks: number;
  /** Ответы на задания, ждущие проверки */
  pendingAnswers: number;
  todayAttendance: { peopleOnPhoto: number | null; presentStudentIds: string[] } | null;
}

/** Дисциплина из каталога учреждения */
export interface Subject {
  id: string;
  name: string;
  /** В скольких группах ведётся */
  groups: number;
}

/** Дисциплина в группе и её преподаватель */
export interface GroupSubject {
  id: string;
  subject: { id: string; name: string };
  teacher: { id: string; name: string };
  /** Сколько раз стоит в расписании: вместе с дисциплиной уйдут и эти занятия */
  scheduled: number;
}

/** Дисциплина группы глазами преподавателя: mine — ведёт её он сам */
export interface LessonSubject extends GroupSubject {
  mine: boolean;
}

/** Сводка по дисциплине за период: уроки, посещаемость и баллы; subject = null — без дисциплины */
export interface SubjectSummary {
  subject: { id: string; name: string } | null;
  lessons: number;
  /** Доля отмеченных присутствующими, 0–1; null — уроков не было */
  attendance: number | null;
  earned: number;
  lost: number;
}
