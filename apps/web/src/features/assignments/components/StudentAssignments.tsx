import { useEffect, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { ClipboardTextIcon } from '@phosphor-icons/react';
import type { StudentAssignment } from '../../../lib/api';
import { useLoad } from '../../../lib/hooks';
import { EmptyState, ErrorBox, Skeleton } from '../../../ui';
import { useNotifications } from '../../notifications';
import { WorkCard, WorkForm } from '../../works';
import { fetchStudentAssignments, submitAnswer } from '../api';
import { STATUS } from '../status';
import { AssignmentBody, AssignmentMeta } from './AssignmentInfo';

/**
 * Задания ученика: несданные и возвращённые раскрыты сразу, в них форма ответа. Открытый список
 * снимает значок новых заданий и решений
 */
export function StudentAssignments() {
  const { refresh } = useNotifications();
  const { data, setData, error, reload } = useLoad(async () => {
    const list = await fetchStudentAssignments();
    void refresh();
    return list;
  }, []);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  // Ссылка на срок с главной или из календаря ведёт сразу к своему заданию
  const target = useLocation().hash.slice(1);
  const loaded = !!data;
  useEffect(() => {
    if (!loaded || !target) return;
    const item = document.getElementById(target);
    item?.scrollIntoView({ block: 'start' });
    item?.focus({ preventScroll: true });
  }, [loaded, target]);
  const isOpen = (a: StudentAssignment) => open[a.id] ?? (a.status === 'NONE' || a.status === 'RETURNED' || a.id === target);

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-48 max-w-2xl" />;
  if (!data.length) {
    return (
      <EmptyState icon={<ClipboardTextIcon size={28} />} title="Заданий пока нет">
        Когда преподаватель выдаст задание, оно появится здесь.
      </EmptyState>
    );
  }
  return (
    <ul className="max-w-2xl space-y-3" aria-label="Задания">
      {data.map((a) => {
        const { label, className } = STATUS[a.status];
        const canAnswer = a.status === 'NONE' || a.status === 'RETURNED';
        return (
          <li key={a.id} id={a.id} tabIndex={a.id === target ? -1 : undefined} className="card scroll-mt-24 space-y-3 p-4">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <h2 className="min-w-0 break-words text-lg">{a.title}</h2>
              <span className="flex flex-wrap gap-1.5">
                {a.isNew && <span className="chip bg-accent text-xs text-on-accent">Новое</span>}
                <span className={`chip text-xs ${className}`}>{a.status === 'RETURNED' ? 'Вернули на доработку' : label}</span>
              </span>
            </div>
            <AssignmentMeta assignment={a} overdue={a.overdue} />
            <button
              className="btn btn-ghost btn-sm -ml-3"
              aria-expanded={isOpen(a)}
              aria-label={`${isOpen(a) ? 'Свернуть' : 'Подробнее'}: ${a.title}`}
              onClick={() => setOpen({ ...open, [a.id]: !isOpen(a) })}
            >
              {isOpen(a) ? 'Свернуть' : 'Подробнее'}
            </button>
            {isOpen(a) && (
              <div className="space-y-3">
                <AssignmentBody assignment={a} />
                {a.works.length > 0 && (
                  <ul className="space-y-3" aria-label="Мои ответы">
                    {a.works.map((w) => <WorkCard key={w.id} work={w} answer level={3} />)}
                  </ul>
                )}
                {canAnswer && <WorkForm onSubmitted={setData} answerTo={{ send: (answer) => submitAnswer(a.id, answer) }} />}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
