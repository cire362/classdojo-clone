import type { ReactNode } from 'react';
import { CalendarCheckIcon } from '@phosphor-icons/react';
import { ABSENCE_LABELS, markTitle, type AttendanceTotals, type Mark } from '@heroes/shared/attendance';
import { nthLesson } from '@heroes/shared/terms';
import type { Profile } from '../../../lib/api';
import { formatDate, pluralize } from '../../../lib/hooks';
import { EmptyState } from '../../../ui';
import { useTerms } from '../../auth';

/** Пропуски по причинам и опоздания; нулевые части не пишутся */
export function absenceSummary({ missed, unexcused, sick, excused, late }: AttendanceTotals): string {
  const parts = [
    unexcused && `без причины ${unexcused}`,
    sick && `по болезни ${sick}`,
    excused && `по уважительной причине ${excused}`,
  ].filter(Boolean);
  return [
    missed && `Пропущено ${missed}: ${parts.join(', ')}.`,
    late && `Опозданий: ${late}.`,
  ].filter(Boolean).join(' ');
}

const chipTone = ({ present, note }: Mark) => {
  if (note === 'LATE') return 'bg-accent/25 text-ink';
  if (present) return 'bg-plus-bg text-plus';
  return note ? 'bg-surface-2 text-ink' : 'bg-minus-bg text-minus';
};

const chipNote = ({ present, note }: Mark) => {
  if (note === 'LATE') return 'опоздание';
  if (present) return '';
  return ABSENCE_LABELS[note === 'SICK' || note === 'EXCUSED' ? note : 'NONE'].toLowerCase();
};

/** Посещаемость ученика: итог и отметки по занятиям. actions — действия преподавателя */
export function AttendanceHistory({ attendance, actions }: { attendance: Profile['attendance']; actions?: ReactNode }) {
  const t = useTerms();
  const { attended, total, records } = attendance;
  if (!total) return <EmptyState icon={<CalendarCheckIcon size={28} />} title="Отметок пока нет" />;
  const summary = absenceSummary(attendance);
  const severalPerDay = new Set(records.filter((r, i) => records[i + 1]?.date === r.date).map((r) => r.date));
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-lg">
          Был на <b className="tabular-nums">{attended}</b> из <b className="tabular-nums">{total}</b>{' '}
          {pluralize(total, t.lesson.one.gen, t.lesson.many.gen, t.lesson.many.gen)}
        </p>
        {summary && <p className="tabular-nums text-ink-soft">{summary}</p>}
      </div>
      {actions}
      <ul className="flex flex-wrap gap-2">
        {records.map((r) => (
          <li
            key={`${r.date}-${r.lesson}`}
            className={`rounded-full px-3 py-1.5 text-sm font-medium ${chipTone(r)}`}
            title={markTitle(r)}
          >
            {formatDate(r.date)}
            {r.lesson > 1 || severalPerDay.has(r.date) ? `, ${nthLesson(t, r.lesson)}` : ''}
            {chipNote(r) && `, ${chipNote(r)}`}
          </li>
        ))}
      </ul>
    </div>
  );
}
