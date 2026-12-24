import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CaretRightIcon } from '@phosphor-icons/react';
import { ATTENTION } from '@heroes/shared/attention';
import type { AttentionStudent } from '../../../lib/api';
import { pluralize, useLoad } from '../../../lib/hooks';
import { ErrorBox } from '../../../ui';
import { useTerms } from '../../auth';
import { fetchAttention } from '../api';

const SHOWN = 5;

/** Что не так: пропуски без причины и просроченные задания */
function Reasons({ student }: { student: AttentionStudent }) {
  const t = useTerms();
  const { unexcused, lessons, overdue } = student;
  return (
    <span className="mt-0.5 block text-sm text-ink-soft">
      {unexcused > 0 && (
        <span className="block">
          Без причины пропущено <b className="tabular-nums text-minus">{unexcused}</b> из {lessons}{' '}
          {pluralize(lessons, t.lesson.one.gen, t.lesson.many.gen, t.lesson.many.gen)}
        </span>
      )}
      {overdue.length > 0 && (
        <span className="block break-words">
          Не сдано в срок: <b className="tabular-nums text-minus">{overdue.length}</b>,{' '}
          {overdue.slice(0, 2).map((a) => `«${a.title}»${a.subject ? ` (${a.subject})` : ''}`).join(', ')}
          {overdue.length > 2 && ` и ещё ${overdue.length - 2}`}
        </span>
      )}
    </span>
  );
}

/**
 * Кто требует внимания куратора. В группе (groupId) пустой список говорит, что всё в порядке;
 * на главной преподавателя без таких учеников блока нет вовсе.
 */
export function AttentionList({ groupId }: { groupId?: string }) {
  const t = useTerms();
  const { data, error, reload } = useLoad(() => fetchAttention(groupId), [groupId]);
  const [all, setAll] = useState(false);
  if (error) return groupId ? <ErrorBox message={error} onRetry={reload} /> : null;
  if (!data || (!groupId && !data.students.length)) return null;
  const { students } = data;
  const shown = all ? students : students.slice(0, SHOWN);
  return (
    <section className="space-y-3" aria-labelledby="attention">
      <div className="space-y-1">
        <h2 id="attention" className="text-lg">Требуют внимания{students.length > 0 && ` (${students.length})`}</h2>
        <p className="text-sm text-ink-soft">
          От {ATTENTION.unexcused} пропусков без причины за {ATTENTION.days} дней (и не меньше {ATTENTION.share * 100}%{' '}
          {t.lesson.many.gen}) или от {ATTENTION.overdue} просроченных заданий.
          {!students.length && ' Сейчас таких нет.'}
        </p>
      </div>
      {students.length > 0 && (
        <ul className="card divide-y divide-line overflow-hidden">
          {shown.map((s) => (
            <li key={s.id}>
              <Link to={`/s/${s.id}`} className="flex items-center gap-3 px-4 py-3 transition hover:bg-surface-2">
                <span className="min-w-0 flex-1">
                  <span className="block break-words font-medium">
                    {s.name}
                    {!groupId && <span className="font-normal text-ink-soft">, {s.group.name}</span>}
                  </span>
                  <Reasons student={s} />
                </span>
                <CaretRightIcon size={18} aria-hidden className="shrink-0 text-ink-soft" />
              </Link>
            </li>
          ))}
        </ul>
      )}
      {!all && students.length > SHOWN && (
        <button className="btn btn-secondary btn-sm" onClick={() => setAll(true)}>Показать ещё {students.length - SHOWN}</button>
      )}
    </section>
  );
}
