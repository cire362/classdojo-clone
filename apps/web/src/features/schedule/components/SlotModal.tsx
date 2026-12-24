import { useState, type FormEvent } from 'react';
import { LESSON_WEEKS, LESSONS_PER_DAY, WEEK_LABELS, WEEKDAYS, type LessonWeek } from '@heroes/shared/schedule';
import { cap, nthLesson } from '@heroes/shared/terms';
import type { GroupSchedule, LessonSubject, ScheduleSlot } from '../../../lib/api';
import { Modal } from '../../../ui';
import { useToast } from '../../../ui/Toast';
import { useTerms } from '../../auth';
import { removeSlot, saveSlot } from '../api';
import { timeLabel } from '../labels';

/** Первый свободный номер дня: занятия вносят подряд */
export function freeLesson(slots: ScheduleSlot[], weekday: number): number {
  const taken = slots.filter((s) => s.weekday === weekday).map((s) => s.lesson);
  return Array.from({ length: LESSONS_PER_DAY }, (_, i) => i + 1).find((n) => !taken.includes(n)) ?? LESSONS_PER_DAY;
}

/** Новое занятие на день weekday или правка существующего */
export function SlotModal({ groupId, schedule, subjects, slot, weekday, onClose, onSaved }: {
  groupId: string;
  schedule: GroupSchedule;
  subjects: LessonSubject[];
  slot: ScheduleSlot | null;
  weekday: number;
  onClose: () => void;
  onSaved: (next: GroupSchedule) => void;
}) {
  const t = useTerms();
  const toast = useToast();
  const [form, setForm] = useState({
    weekday: slot?.weekday ?? weekday,
    lesson: slot?.lesson ?? freeLesson(schedule.slots, weekday),
    week: slot?.week ?? ('EVERY' as LessonWeek),
    subjectId: slot?.subject.id ?? (subjects.length === 1 ? subjects[0].subject.id : ''),
    room: slot?.room ?? '',
  });
  const [busy, setBusy] = useState(false);
  const set = (patch: Partial<typeof form>) => setForm({ ...form, ...patch });
  const { lesson: { one: lesson }, lessonNeuter: neuter } = t;

  async function run(request: () => Promise<GroupSchedule>, done: (next: GroupSchedule) => void) {
    setBusy(true);
    try {
      const next = await request();
      onSaved(next);
      done(next);
    } catch (err) {
      toast({ text: (err as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }
  const save = () => saveSlot(groupId, slot?.id ?? null, { ...form, room: form.room.trim() });
  function submit(e: FormEvent) {
    e.preventDefault();
    void run(save, onClose);
  }
  /** Окно остаётся открытым на следующем номере того же дня: неделю вносят одним заходом */
  const saveAndNext = () =>
    run(save, (next) => {
      toast({ text: `Добавлено: ${WEEKDAYS[form.weekday - 1]}, ${nthLesson(t, form.lesson)}`, tone: 'ok' });
      setForm({ ...form, lesson: freeLesson(next.slots, form.weekday), subjectId: '', room: '' });
    });

  return (
    <Modal open title={slot ? `${cap(lesson.nom)} в расписании` : `${neuter ? 'Новое' : 'Новый'} ${lesson.nom}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <div>
          <label className="label" htmlFor="slot-subject">{cap(t.subject.one.nom)}</label>
          <select id="slot-subject" className="input" value={form.subjectId} onChange={(e) => set({ subjectId: e.target.value })}>
            <option value="">Выберите</option>
            {subjects.map((s) => <option key={s.id} value={s.subject.id}>{s.subject.name}, {s.teacher.name}</option>)}
          </select>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="slot-weekday">День недели</label>
            <select id="slot-weekday" className="input" value={form.weekday} onChange={(e) => set({ weekday: Number(e.target.value) })}>
              {WEEKDAYS.map((name, i) => <option key={name} value={i + 1}>{cap(name)}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="slot-lesson">Номер {lesson.gen}</label>
            <select id="slot-lesson" className="input" value={form.lesson} onChange={(e) => set({ lesson: Number(e.target.value) })}>
              {Array.from({ length: LESSONS_PER_DAY }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>{[n, timeLabel(schedule.times, n)].filter(Boolean).join(', ')}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="slot-week">Повторяется</label>
            <select id="slot-week" className="input" value={form.week} onChange={(e) => set({ week: e.target.value as LessonWeek })}>
              {LESSON_WEEKS.map((week) => <option key={week} value={week}>{cap(WEEK_LABELS[week])}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="slot-room">Кабинет, если нужен</label>
            <input id="slot-room" className="input" maxLength={40} value={form.room} onChange={(e) => set({ room: e.target.value })} />
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button className="btn btn-primary" disabled={busy || !form.subjectId}>Сохранить</button>
          {slot ? (
            <button
              type="button"
              className="btn btn-danger"
              disabled={busy}
              onClick={() => run(() => removeSlot(groupId, slot.id), onClose)}
            >
              Удалить
            </button>
          ) : (
            <button type="button" className="btn btn-secondary" disabled={busy || !form.subjectId} onClick={saveAndNext}>
              Сохранить и добавить ещё
            </button>
          )}
        </div>
      </form>
    </Modal>
  );
}
