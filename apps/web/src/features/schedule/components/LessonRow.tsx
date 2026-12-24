import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { LessonTime } from '@heroes/shared/schedule';
import { nthLesson } from '@heroes/shared/terms';
import type { ScheduleSlot } from '../../../lib/api';
import { useTerms } from '../../auth';
import { roomLabel, timeLabel } from '../labels';

/** Строка расписания: номер, дисциплина, время и кабинет. who — преподаватель или группа, смотря кто смотрит */
export function LessonRow({ slot, times, who, to, badge, children }: {
  slot: ScheduleSlot;
  times: LessonTime[];
  who: string;
  /** Куда ведёт занятие */
  to?: string;
  badge?: ReactNode;
  children?: ReactNode;
}) {
  const t = useTerms();
  const details = [timeLabel(times, slot.lesson), slot.room && roomLabel(slot.room), who].filter(Boolean).join(', ');
  const body = (
    <>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="min-w-0 break-words font-semibold">{slot.subject.name}</span>
        {badge}
      </span>
      <span className="block break-words text-sm text-ink-soft tabular-nums">{details}</span>
    </>
  );
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <span className="w-5 shrink-0 self-start font-display text-lg leading-6 tabular-nums" aria-hidden>{slot.lesson}</span>
      <span className="sr-only">{nthLesson(t, slot.lesson)}: </span>
      {to
        ? <Link to={to} className="min-w-0 flex-1 rounded-lg hover:underline">{body}</Link>
        : <span className="min-w-0 flex-1">{body}</span>}
      {children}
    </li>
  );
}
