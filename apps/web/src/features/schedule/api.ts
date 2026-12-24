import type { LessonWeek } from '@heroes/shared/schedule';
import { api, type Bells, type GroupSchedule, type TeacherSchedule } from '../../lib/api';

export interface SlotInput {
  weekday: number;
  lesson: number;
  week: LessonWeek;
  subjectId: string;
  room: string;
}

export const fetchTeacherSchedule = () => api<TeacherSchedule>('GET', '/teacher/schedule');

/** Расписание группы для студента и родителя: адрес свой у каждой роли */
export const fetchSchedule = (path = '/student/schedule') => api<GroupSchedule>('GET', path);

const groupPath = (groupId: string) => `/teacher/groups/${groupId}/schedule`;

export const fetchGroupSchedule = (groupId: string) => api<GroupSchedule>('GET', groupPath(groupId));

export const saveSlot = (groupId: string, slotId: string | null, data: SlotInput) =>
  slotId
    ? api<GroupSchedule>('PUT', `${groupPath(groupId)}/${slotId}`, data)
    : api<GroupSchedule>('POST', groupPath(groupId), data);

export const removeSlot = (groupId: string, slotId: string) => api<GroupSchedule>('DELETE', `${groupPath(groupId)}/${slotId}`);

export const clearSchedule = (groupId: string) => api<GroupSchedule>('DELETE', groupPath(groupId));

export const fetchBells = () => api<Bells>('GET', '/admin/bells');

export const saveBells = (data: Bells) => api<Bells>('PUT', '/admin/bells', data);
