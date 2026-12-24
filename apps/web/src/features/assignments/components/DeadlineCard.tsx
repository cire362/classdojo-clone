import { Link } from 'react-router-dom';
import type { Deadline } from '../../../lib/api';
import { STATUS, isOverdue } from '../status';

/** Срок сдачи в календаре: ученику и родителю — состояние ответа, преподавателю — сколько уже сдали */
export function DeadlineCard({ deadline, to }: { deadline: Deadline; to?: string }) {
  const { title, subject, status, progress } = deadline;
  const chip = status && (isOverdue(deadline) ? { ...STATUS[status], className: 'bg-minus-bg text-minus' } : STATUS[status]);
  const body = (
    <>
      <span className="w-12 shrink-0 font-semibold">Срок</span>
      <span className="min-w-0 flex-1">
        <span className="block break-words font-semibold">{title}</span>
        <span className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-soft">
          <span className="min-w-0 break-words">{subject ?? 'Задание'}</span>
          {chip && <span className={`chip text-xs ${chip.className}`}>{chip.label}</span>}
          {progress && <span className="tabular-nums">Сдали {progress.submitted} из {progress.assigned}</span>}
        </span>
      </span>
    </>
  );
  return to ? (
    <Link to={to} className="card flex items-start gap-3 p-4 transition hover:ring-2 hover:ring-line">{body}</Link>
  ) : (
    <div className="card flex items-start gap-3 p-4">{body}</div>
  );
}
