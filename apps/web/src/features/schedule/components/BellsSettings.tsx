import { useState, type FormEvent } from 'react';
import { PlusIcon, TrashIcon } from '@phosphor-icons/react';
import { LESSONS_PER_DAY, toMinutes, WEEK_LABELS, weekOf, type LessonTime } from '@heroes/shared/schedule';
import { nthLesson } from '@heroes/shared/terms';
import type { Bells } from '../../../lib/api';
import { dateKey, useLoad } from '../../../lib/hooks';
import { ErrorBox, Skeleton } from '../../../ui';
import { useToast } from '../../../ui/Toast';
import { useTerms } from '../../auth';
import { fetchBells, saveBells } from '../api';
import { timeLabel } from '../labels';

const BREAK = 10;
const text = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Следующий звонок: через перемену и такой же длины, как прошлый. За полночь не выходим */
function nextTime(times: LessonTime[], minutes: number): LessonTime {
  const last = times.at(-1);
  const start = last ? toMinutes(last.end) + BREAK : 8 * 60 + 30;
  const length = last ? toMinutes(last.end) - toMinutes(last.start) : minutes;
  const end = Math.min(start + length, 23 * 60 + 59);
  return { start: text(Math.min(start, end)), end: text(end) };
}

/** Звонки и чередование недель: общие для всех групп учреждения */
export function BellsSettings({ canEdit }: { canEdit: boolean }) {
  const { data, setData, error, reload } = useLoad(() => fetchBells(), []);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!data) return <Skeleton className="h-64" />;
  return canEdit ? <BellsForm bells={data} onSaved={setData} /> : <BellsView bells={data} />;
}

function Intro() {
  const t = useTerms();
  return (
    <>
      <h2 className="text-lg">Звонки</h2>
      <p className="text-sm text-ink-soft">
        По звонкам расписание групп показывает время {t.lesson.many.gen}, а преподавателю сразу открывается то, которое идёт.
      </p>
    </>
  );
}

function BellsView({ bells }: { bells: Bells }) {
  const t = useTerms();
  return (
    <section className="max-w-2xl space-y-4">
      <Intro />
      {bells.times.length === 0 && <p className="text-ink-soft">Звонки пока не заданы.</p>}
      {bells.times.length > 0 && (
        <ul className="card divide-y divide-line">
          {bells.times.map((_, i) => (
            <li key={i} className="flex justify-between gap-3 px-4 py-3 tabular-nums">
              <span>{nthLesson(t, i + 1)}</span>
              <b>{timeLabel(bells.times, i + 1)}</b>
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm">Сейчас идёт {WEEK_LABELS[weekOf(dateKey(), bells.evenFirst)]}.</p>
    </section>
  );
}

function BellsForm({ bells, onSaved }: { bells: Bells; onSaved: (next: Bells) => void }) {
  const t = useTerms();
  const toast = useToast();
  const [form, setForm] = useState(bells);
  const [busy, setBusy] = useState(false);
  const { times, evenFirst } = form;
  const change = (index: number, patch: Partial<LessonTime>) =>
    setForm({ ...form, times: times.map((time, i) => (i === index ? { ...time, ...patch } : time)) });

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const next = await saveBells(form);
      onSaved(next);
      setForm(next);
      toast({ text: 'Звонки сохранены', tone: 'ok' });
    } catch (err) {
      toast({ text: (err as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="max-w-2xl space-y-4">
      <Intro />
      <form onSubmit={save} className="space-y-5" noValidate>
        {times.length > 0 && (
          <ul className="card divide-y divide-line">
            {times.map((time, i) => {
              const name = nthLesson(t, i + 1);
              return (
                <li key={i} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
                  <span className="w-28 font-semibold">{name}</span>
                  <span className="flex min-w-0 items-center gap-2">
                    <input
                      type="time" className="input w-28 px-3 py-2" aria-label={`${name}: начало`}
                      value={time.start} onChange={(e) => change(i, { start: e.target.value })}
                    />
                    <span aria-hidden>–</span>
                    <input
                      type="time" className="input w-28 px-3 py-2" aria-label={`${name}: конец`}
                      value={time.end} onChange={(e) => change(i, { end: e.target.value })}
                    />
                  </span>
                  {i === times.length - 1 && (
                    <button
                      type="button" className="icon-btn ml-auto hover:text-minus" aria-label={`Убрать: ${name}`}
                      onClick={() => setForm({ ...form, times: times.slice(0, -1) })}
                    >
                      <TrashIcon size={20} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
        {times.length < LESSONS_PER_DAY && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => setForm({ ...form, times: [...times, nextTime(times, t.kind === 'SCHOOL' ? 45 : 90)] })}
          >
            <PlusIcon size={18} aria-hidden /> {nthLesson(t, times.length + 1)}
          </button>
        )}
        <div>
          <label className="label" htmlFor="first-week">Первая учебная неделя сентября</label>
          <select
            id="first-week"
            className="input"
            value={evenFirst ? 'EVEN' : 'ODD'}
            onChange={(e) => setForm({ ...form, evenFirst: e.target.value === 'EVEN' })}
          >
            <option value="ODD">Нечётная (числитель)</option>
            <option value="EVEN">Чётная (знаменатель)</option>
          </select>
          <p className="mt-1 text-sm text-ink-soft">
            Нужно, если {t.lesson.many.nom} чередуются по неделям. Сейчас идёт {WEEK_LABELS[weekOf(dateKey(), evenFirst)]}.
          </p>
        </div>
        <button className="btn btn-primary" disabled={busy || times.some((time) => !time.start || !time.end)}>Сохранить</button>
      </form>
    </section>
  );
}
