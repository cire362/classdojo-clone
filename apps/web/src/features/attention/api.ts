import { api, type Attention } from '../../lib/api';

/** Без группы — по всем своим группам преподавателя */
export const fetchAttention = (groupId?: string) =>
  api<Attention>('GET', groupId ? `/teacher/groups/${groupId}/attention` : '/teacher/attention');
