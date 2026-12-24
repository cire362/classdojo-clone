import { useState } from 'react';
import { CalendarBlankIcon, CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react';
import { lessonsOn, mondayOf, shiftDay, WEEK_LABELS, weekOf } from '@heroes/shared/schedule';
import { cap } from '@heroes/shared/terms';
import type { Bells, ScheduleSlot } from '../../../lib/api';
import { formatDate, useLoad } from '../../../lib/hooks';
import { EmptyState, ErrorBox, Skeleton } from '../../../ui';
import { useTerms } from '../../auth';
import { fetchSchedule, fetchTeacherSchedule } from '../api';
import { useNow } from '../hooks/useNow';
import { weekTitle } from '../labels';
import { LessonRow } from './LessonRow';

/** Неделя по дням с листанием: чередование недель уже учтено, показаны только занятия этой недели */
function WeekSchedule<T extends ScheduleSlot>({ schedule, who, to }: {
  schedule: Bells & { slots: T[] };
  who: (slot: T) => string;
  to?: (slot: T) => string;
}) {
  const t = useTerms();
  const { today } = useNow();
  const [shift, setShift] = useState(0);
  const { slots, times, evenFirst } = schedule;
  const monday = shiftDay(mondayOf(today), shift * 7);
  const days = Array.from({ length: 7 }, (_, i) => shiftDay(monday, i))
    .map((date) => ({ date, lessons: lessonsOn(slots, date, evenFirst) }))
    .filter((d) => d.lessons.length);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <button className="icon-btn" aria-label="Предыдущая неделя" onClick={() => setShift(shift - 1)}>
          <CaretLeftIcon size={20} />
        </button>
        <h2 aria-live="polite" className="min-w-40 text-center text-lg">{weekTitle(monday)}</h2>
        <button className="icon-btn" aria-label="Следующая неделя" onClick={() => setShift(shift + 1)}>
          <CaretRightIcon size={20} />
        </button>
        {shift !== 0 && <button className="btn btn-ghost btn-sm" onClick={() => setShift(0)}>Эта неделя</button>}
        {slots.some((s) => s.week !== 'EVERY') && (
          <p className="text-sm text-ink-soft">{cap(WEEK_LABELS[weekOf(monday, evenFirst)])}</p>
        )}
      </div>
      {days.length === 0 && <p className="text-ink-soft">На этой неделе {t.lesson.many.gen} нет.</p>}
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {days.map(({ date, lessons }) => (
          <section key={date} className="min-w-0" aria-label={formatDate(date)}>
            <h3 className="mb-2 flex min-h-6 items-center gap-2 font-sans text-sm font-semibold text-ink-soft">
              {formatDate(date)}
              {date === today && <span className="chip bg-accent text-xs text-on-accent">Сегодня</span>}
            </h3>
            <ul className="card divide-y divide-line overflow-hidden">
              {lessons.map((slot) => <LessonRow key={slot.id} slot={slot} times={times} who={who(slot)} to={to?.(slot)} />)}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

/** Неделя преподавателя по всем его группам */
export function TeacherWeek() {
  const t = useTerms();
  const { data, error, reload } = useLoad(() => fetchTeacherSchedule(), []);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-64" />;
  if (!data.slots.length) {
    return (
      <EmptyState icon={<CalendarBlankIcon />} title="Расписания пока нет">
        Его составляет создатель группы: вкладка «Расписание» в группе. Здесь соберутся ваши {t.lesson.many.nom} из всех групп.
      </EmptyState>
    );
  }
  return <WeekSchedule schedule={data} who={(s) => s.group.name} to={(s) => `/g/${s.group.id}`} />;
}

/** Неделя группы для студента и родителя */
export function FamilyWeek({ path }: { path?: string }) {
  const { data, error, reload } = useLoad(() => fetchSchedule(path), [path]);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-64" />;
  if (!data.slots.length) {
    return (
      <EmptyState icon={<CalendarBlankIcon />} title="Расписания пока нет">
        Оно появится, когда его составит преподаватель.
      </EmptyState>
    );
  }
  return <WeekSchedule schedule={data} who={(s) => s.teacher} />;
}
