import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CalendarBlankIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';
import { WEEK_LABELS, WEEKDAYS } from '@heroes/shared/schedule';
import { cap, nthLesson } from '@heroes/shared/terms';
import type { GroupSchedule as Schedule, ScheduleSlot } from '../../../lib/api';
import { useLoad } from '../../../lib/hooks';
import { EmptyState, ErrorBox, Modal, Skeleton } from '../../../ui';
import { useToast } from '../../../ui/Toast';
import { useTerms } from '../../auth';
import { useGroup } from '../../groups';
import { clearSchedule, fetchGroupSchedule } from '../api';
import { LessonRow } from './LessonRow';
import { SlotModal } from './SlotModal';

/** Расписание группы у преподавателя: обе недели сразу. Составляет его создатель группы, остальные смотрят */
export function GroupSchedule() {
  const t = useTerms();
  const toast = useToast();
  const { data: group, reload: reloadGroup } = useGroup();
  const { id, isOwner, archivedAt } = group.group;
  const { data, setData, error, reload } = useLoad(() => fetchGroupSchedule(id), [id]);
  const [editing, setEditing] = useState<{ slot: ScheduleSlot | null; weekday: number } | null>(null);
  const [clearing, setClearing] = useState(false);
  const canEdit = isOwner && !archivedAt;
  const { lesson } = t;

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-64" />;

  function saved(next: Schedule) {
    setData(next);
    // Расписание решает, какая дисциплина стоит на экране занятия
    void reloadGroup();
  }
  async function clear() {
    setClearing(false);
    try {
      saved(await clearSchedule(id));
      toast({ text: 'Расписание очищено. Отметки и баллы остались', tone: 'ok' });
    } catch (err) {
      toast({ text: (err as Error).message, tone: 'error' });
    }
  }

  const days = WEEKDAYS.map((name, i) => ({ name, weekday: i + 1, slots: data.slots.filter((s) => s.weekday === i + 1) }));
  const shown = days.filter((d) => d.slots.length);
  const noSubjects = group.subjects.length === 0;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl">Расписание</h2>
        {canEdit && !noSubjects && (
          <button className="btn btn-primary btn-sm" onClick={() => setEditing({ slot: null, weekday: shown.at(-1)?.weekday ?? 1 })}>
            <PlusIcon size={18} aria-hidden /> {cap(lesson.one.nom)}
          </button>
        )}
      </div>
      {shown.length === 0 && (
        <EmptyState icon={<CalendarBlankIcon />} title="Расписания пока нет">
          {canEdit && noSubjects ? (
            <>
              Сначала назначьте {t.subject.many.acc} и преподавателей:{' '}
              <Link className="font-semibold underline" to={`/g/${id}/students`}>{cap(t.student.many.nom)}</Link>, «Настройки группы».
            </>
          ) : canEdit ? (
            <>
              Внесите {lesson.many.acc} недели. {cap(t.subject.one.nom)} и номер {lesson.one.gen} будут подставляться в отметку сами,
              а {t.student.many.nom} увидят расписание у себя.
            </>
          ) : (
            'Его составляет создатель группы.'
          )}
        </EmptyState>
      )}
      {shown.length > 0 && !data.times.length && (
        <p className="text-sm text-ink-soft">
          Время {lesson.many.gen} не показано: администрация ещё не задала звонки.
        </p>
      )}
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
        {shown.map(({ name, weekday, slots }) => (
          <section key={weekday} className="min-w-0" aria-label={cap(name)}>
            <div className="mb-1 flex min-h-11 items-center justify-between gap-2">
              <h3 className="font-sans text-base font-semibold">{cap(name)}</h3>
              {canEdit && (
                <button
                  className="icon-btn"
                  aria-label={`Добавить ${lesson.one.acc}: ${name}`}
                  onClick={() => setEditing({ slot: null, weekday })}
                >
                  <PlusIcon size={18} />
                </button>
              )}
            </div>
            <ul className="card divide-y divide-line overflow-hidden">
              {slots.map((slot) => (
                <LessonRow
                  key={slot.id}
                  slot={slot}
                  times={data.times}
                  who={slot.teacher}
                  badge={slot.week !== 'EVERY' && <span className="chip bg-surface-2 text-xs text-ink">{cap(WEEK_LABELS[slot.week])}</span>}
                >
                  {canEdit && (
                    <button
                      className="icon-btn -mr-2"
                      aria-label={`Изменить: ${name}, ${nthLesson(t, slot.lesson)}, ${slot.subject.name}`}
                      onClick={() => setEditing({ slot, weekday })}
                    >
                      <PencilSimpleIcon size={18} />
                    </button>
                  )}
                </LessonRow>
              ))}
            </ul>
          </section>
        ))}
      </div>
      {canEdit && shown.length > 0 && (
        <button className="btn btn-ghost btn-sm -ml-3" onClick={() => setClearing(true)}>Очистить расписание</button>
      )}
      <Modal open={clearing} title="Очистить расписание?" onClose={() => setClearing(false)}>
        <div className="space-y-5">
          <p>
            Все {lesson.many.nom} уйдут из расписания группы, вернуть их нельзя. Отметки, баллы и {t.subject.many.nom} останутся.
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-danger" onClick={clear}>Очистить</button>
            <button className="btn btn-secondary" onClick={() => setClearing(false)}>Отмена</button>
          </div>
        </div>
      </Modal>
      {editing && (
        <SlotModal
          key={editing.slot?.id ?? 'new'}
          groupId={id}
          schedule={data}
          subjects={group.subjects}
          slot={editing.slot}
          weekday={editing.weekday}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
    </div>
  );
}
