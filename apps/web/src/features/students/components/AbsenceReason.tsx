import { useId, useState, type FormEvent } from 'react';
import { ABSENCE_LABELS, ABSENCE_NOTES, type AbsenceNote } from '@heroes/shared/attendance';
import type { Profile } from '../../../lib/api';
import { dateKey, pluralize } from '../../../lib/hooks';
import { Modal } from '../../../ui';
import { useToast } from '../../../ui/Toast';
import { excuseAbsences } from '../api';

/** Причина пропусков за дни справки: преподаватель указывает её сразу для всех пропусков периода */
export function AbsenceReason({ studentId, records, onSaved }: {
  studentId: string;
  records: Profile['attendance']['records'];
  onSaved: () => Promise<unknown>;
}) {
  const id = useId();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState<AbsenceNote | 'NONE'>('SICK');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const missed = records.filter((r) => !r.present);
  if (!missed.length) return null;
  const chosen = missed.filter((r) => r.date >= from && r.date <= to).length;

  function start() {
    // Чаще всего оформляют последний пропуск: с него и начинается период
    setFrom(missed[0].date);
    setTo(missed[0].date);
    setNote('SICK');
    setOpen(true);
  }

  async function save(e: FormEvent) {
    e.preventDefault();
    if (busy || !chosen) return;
    setBusy(true);
    try {
      const { updated } = await excuseAbsences(studentId, { from, to, note: note === 'NONE' ? null : note });
      setOpen(false);
      await onSaved();
      const what = `${updated} ${pluralize(updated, 'пропуске', 'пропусках', 'пропусках')}`;
      toast(updated
        ? { text: `Причина указана в ${what}`, tone: 'ok' }
        : { text: 'Эти пропуски отмечены в другой группе, изменить их может её преподаватель', tone: 'error' });
    } catch (err) {
      toast({ text: (err as Error).message, tone: 'error' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button type="button" className="btn btn-secondary btn-sm" onClick={start}>Указать причину пропусков</button>
      <Modal open={open} title="Причина пропусков" onClose={() => setOpen(false)}>
        <form className="space-y-4" onSubmit={save}>
          <div>
            <label className="label" htmlFor={`${id}-note`}>Причина</label>
            <select id={`${id}-note`} className="input" value={note} onChange={(e) => setNote(e.target.value as typeof note)}>
              {ABSENCE_NOTES.map((n) => <option key={n} value={n}>{ABSENCE_LABELS[n]}</option>)}
              <option value="NONE">{ABSENCE_LABELS.NONE}</option>
            </select>
          </div>
          <div className="grid gap-3 min-[400px]:grid-cols-2">
            <div>
              <label className="label" htmlFor={`${id}-from`}>С</label>
              <input
                id={`${id}-from`} type="date" className="input px-3" required
                value={from} max={to || dateKey()} onChange={(e) => setFrom(e.target.value)}
              />
            </div>
            <div>
              <label className="label" htmlFor={`${id}-to`}>По</label>
              <input
                id={`${id}-to`} type="date" className="input px-3" required
                value={to} min={from} max={dateKey()} onChange={(e) => setTo(e.target.value)}
              />
            </div>
          </div>
          <p role="status" className="text-sm text-ink-soft">
            {chosen ? `Пропусков за эти дни: ${chosen}. Причина будет указана в каждом.` : 'За эти дни пропусков нет.'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button className="btn btn-primary" disabled={busy || !chosen}>{busy ? 'Сохраняем…' : 'Сохранить'}</button>
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>Отмена</button>
          </div>
        </form>
      </Modal>
    </>
  );
}
