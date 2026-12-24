import { CaretDownIcon } from '@phosphor-icons/react';
import { MARK_STATUSES, isPresent, type MarkStatus } from '@heroes/shared/attendance';

const LABELS: Record<MarkStatus, string> = {
  PRESENT: 'был',
  LATE: 'опоздал',
  ABSENT: 'не был',
  SICK: 'болеет',
  EXCUSED: 'уважительная причина',
};

/** Точная отметка в строке списка: приход и уход меняет переключатель, а здесь — опоздание и причина */
export function MarkSelect({ name, status, disabled, onChange }: {
  name: string;
  status: MarkStatus;
  disabled?: boolean;
  onChange: (status: MarkStatus) => void;
}) {
  const tone = status === 'PRESENT' ? 'text-plus' : status === 'ABSENT' ? 'text-ink-soft' : 'text-ink';
  return (
    <span className={`relative inline-flex max-w-full items-center text-sm font-semibold ${tone}`}>
      <select
        aria-label={`Отметка: ${name}`}
        className={`min-h-8 max-w-full field-sizing-content cursor-pointer appearance-none truncate rounded-lg
          bg-transparent pr-6 hover:bg-surface-2 ${tone}`}
        value={status}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value as MarkStatus)}
      >
        <optgroup label="Пришёл">
          {MARK_STATUSES.filter(isPresent).map((s) => <option key={s} value={s}>{LABELS[s]}</option>)}
        </optgroup>
        <optgroup label="Не пришёл">
          {MARK_STATUSES.filter((s) => !isPresent(s)).map((s) => <option key={s} value={s}>{LABELS[s]}</option>)}
        </optgroup>
      </select>
      <CaretDownIcon size={14} weight="bold" aria-hidden className="pointer-events-none absolute right-1" />
    </span>
  );
}
