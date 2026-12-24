/** Типы ответов API: статистика */
import type { Deadline } from './assignments.js';
import type { PointsSum } from './profile.js';

export interface WeeklyStats {
  groupId: string;
  from: string;
  to: string;
  scope: { kind: 'group' | 'student' | 'team'; id: string; name: string };
  members: number;
  points: PointsSum & { events: number };
  weeks: ({ week: string; from: string; to: string; partial: boolean; events: number } & PointsSum)[];
}

export interface Stats {
  from: string;
  to: string;
  students: {
    id: string;
    name: string;
    login: string;
    earned: number;
    lost: number;
    net: number;
    level: number;
    attended: number;
    sessions: number;
    attendanceRate: number | null;
    late: number;
    missed: number;
    /** Пропуски без причины */
    unexcused: number;
  }[];
  sessions: {
    id: string;
    date: string;
    lesson: number;
    peopleOnPhoto: number | null;
    subtractedTeacher: boolean;
    presentCount: number;
    studentsTotal: number;
    /** Кто присутствовал на уроке: нужен листу Excel */
    present: string[];
  }[];
}

/** Ученик, который часто пропускает без причины или не сдаёт задания: пороги в @heroes/shared/attention */
export interface AttentionStudent {
  id: string;
  name: string;
  group: { id: string; name: string };
  /** Отмеченных занятий за период */
  lessons: number;
  missed: number;
  unexcused: number;
  /** Просроченные задания, старые сверху */
  overdue: Pick<Deadline, 'id' | 'title' | 'subject' | 'dueOn'>[];
}

export interface Attention {
  from: string;
  to: string;
  students: AttentionStudent[];
}
