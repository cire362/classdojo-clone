import { Link } from 'react-router-dom';
import type { Deadline } from '../../../lib/api';
import { dueText, isOverdue } from '../status';

/** Просроченное не должно вытеснить то, что сдавать завтра, поэтому у каждой части свой предел */
const OVERDUE_SHOWN = 2;
const NEXT_SHOWN = 3;

/** Что сдать в первую очередь: недавно просроченное и ближайшие сроки. Без таких заданий блока нет */
export function NextDeadlines({ deadlines }: { deadlines: Deadline[] }) {
  const overdue = deadlines.filter((d) => isOverdue(d));
  const next = deadlines.filter((d) => !isOverdue(d));
  const shown = [...overdue.slice(-OVERDUE_SHOWN), ...next.slice(0, NEXT_SHOWN)];
  if (!shown.length) return null;
  const hidden = deadlines.length - shown.length;
  return (
    <section className="max-w-2xl space-y-3" aria-labelledby="deadlines">
      <h2 id="deadlines" className="text-lg">Нужно сдать</h2>
      <ul className="card divide-y divide-line overflow-hidden">
        {shown.map((d) => (
          <li key={d.id}>
            <Link to={`/assignments#${d.id}`} className="flex items-start justify-between gap-3 px-4 py-3 transition hover:bg-surface-2">
              <span className="min-w-0">
                <span className="block break-words font-medium">{d.title}</span>
                {d.subject && <span className="block break-words text-sm text-ink-soft">{d.subject}</span>}
                {d.status === 'RETURNED' && <span className="block text-sm text-ink-soft">Вернули на доработку</span>}
              </span>
              <span className="shrink-0 text-right text-sm">
                {isOverdue(d) && <span className="block font-semibold text-minus">Срок прошёл</span>}
                <span className={isOverdue(d) ? 'text-ink-soft' : 'font-semibold'}>{dueText(d.dueOn)}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {hidden > 0 && <Link to="/assignments" className="btn btn-secondary btn-sm">Все задания (ещё {hidden})</Link>}
    </section>
  );
}
