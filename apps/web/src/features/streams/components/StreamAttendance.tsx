import { useEffect, useState } from 'react';
import { isPresent } from '@heroes/shared/attendance';
import { LESSONS_PER_DAY } from '@heroes/shared/schedule';
import type { StreamBoard } from '../../../lib/api';
import { dateKey, pluralize, useLoad } from '../../../lib/hooks';
import { ErrorBox } from '../../../ui';
import { useToast } from '../../../ui/Toast';
import { MarkSelect, useMarks } from '../../attendance';
import { fetchStreamAttendance, saveStreamAttendance } from '../api';

const LESSONS = Array.from({ length: LESSONS_PER_DAY }, (_, i) => i + 1);

/** Отметка занятия потока: каждая группа получает свою отметку за этот урок */
export function StreamAttendance({ streamId, groups }: { streamId: string; groups: StreamBoard['groups'] }) {
  const toast = useToast();
  const [date, setDate] = useState(() => dateKey());
  // null — занятие потока по расписанию, его номер приходит с отметкой
  const [lesson, setLesson] = useState<number | null>(null);
  const marks = useMarks();
  const [busy, setBusy] = useState(false);
  const { data, error, reload } = useLoad(() => fetchStreamAttendance(streamId, date, lesson), [streamId, date, lesson]);
  // Пока отметки другой даты или занятия загружаются, на экране прежние: их нельзя записать в новый урок
  const ready = data?.date === date && (lesson === null || data.lesson === lesson);
  const everyone = groups.flatMap((g) => g.students.map((s) => s.id));
  const { restore } = marks;
  useEffect(() => {
    if (data) restore(everyone, data);
    // Список групп на этом экране не меняется: отметки подставляются только с приходом новых
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data]);

  async function save() {
    if (!data) return;
    setBusy(true);
    try {
      const res = await saveStreamAttendance(streamId, { date, lesson: data.lesson, ...marks.body() });
      setLesson(data.lesson);
      toast({ text: `Отмечено: ${res.presentCount} из ${res.studentsTotal}`, tone: 'ok' });
      await reload();
    } catch (err) {
      toast({ text: (err as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4" aria-label="Посещаемость потока">
      <div className="flex flex-wrap items-end gap-3">
        <div>
          <label className="label" htmlFor="stream-date">Дата</label>
          <input
            id="stream-date"
            type="date"
            className="input"
            max={dateKey()}
            value={date}
            onChange={(e) => {
              if (!e.target.value) return;
              setDate(e.target.value);
              setLesson(null);
            }}
          />
        </div>
        <div>
          <label className="label" htmlFor="stream-lesson">Номер занятия</label>
          <select
            id="stream-lesson"
            className="input"
            value={lesson ?? data?.lesson ?? 1}
            onChange={(e) => setLesson(Number(e.target.value))}
          >
            {LESSONS.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        </div>
        <button type="button" className="btn btn-secondary" disabled={!ready} onClick={() => marks.setAll(everyone, true)}>
          Все пришли
        </button>
      </div>
      {error && <ErrorBox message={error} onRetry={reload} />}
      {ready && (
        <p className="text-sm text-ink-soft" role="status">
          {data.marked
            ? `Уже отмечено в ${data.marked} из ${groups.length} ${pluralize(groups.length, 'группы', 'групп', 'групп')}`
            : 'Занятие ещё не отмечено'}
        </p>
      )}
      {groups.map((g) => (
        <fieldset key={g.id} className="card p-4">
          <legend className="px-1 font-semibold">{g.name}</legend>
          <ul className="grid gap-1 sm:grid-cols-2">
            {g.students.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-x-3 rounded-lg px-2 py-1 hover:bg-surface-2">
                <label className="flex min-h-9 min-w-0 flex-1 items-center gap-3">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0"
                    disabled={!ready}
                    checked={isPresent(marks.statusFor(s.id))}
                    onChange={(e) => marks.set(s.id, e.target.checked ? 'PRESENT' : 'ABSENT')}
                  />
                  <span className="min-w-0 break-words">{s.name}</span>
                </label>
                <MarkSelect name={s.name} status={marks.statusFor(s.id)} disabled={!ready} onChange={(next) => marks.set(s.id, next)} />
              </li>
            ))}
          </ul>
        </fieldset>
      ))}
      <button className="btn btn-primary" disabled={busy || !ready} onClick={save}>Сохранить отметку</button>
    </section>
  );
}
