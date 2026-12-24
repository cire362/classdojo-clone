import type { AnswerStatus, Deadline } from '../../lib/api';
import { dateKey, formatDate } from '../../lib/hooks';

/** Состояние ответа: подпись и цвет плашки */
export const STATUS: Record<AnswerStatus, { label: string; className: string }> = {
  NONE: { label: 'Не сдано', className: 'bg-surface-2 text-ink' },
  PENDING: { label: 'На проверке', className: 'bg-surface-2 text-ink' },
  APPROVED: { label: 'Принято', className: 'bg-plus-bg text-plus' },
  RETURNED: { label: 'На доработке', className: 'bg-minus-bg text-minus' },
};

/** Срок прошёл, а сдать ещё есть что */
export const isOverdue = (d: Deadline, today = dateKey()) => d.dueOn < today && (d.status === 'NONE' || d.status === 'RETURNED');

/** «Сегодня», «Завтра» или дата */
export function dueText(dueOn: string): string {
  const now = new Date();
  if (dueOn === dateKey(now)) return 'Сегодня';
  if (dueOn === dateKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1))) return 'Завтра';
  return formatDate(dueOn);
}
