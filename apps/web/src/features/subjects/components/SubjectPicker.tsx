import { cap } from '@heroes/shared/terms';
import { useTerms } from '../../auth';

/** Дисциплина урока: баллы и отметка уходят с ней. Показывается, если у группы есть дисциплины */
export function SubjectPicker({ subjects, value, onChange }: {
  subjects: { subject: { id: string; name: string } }[];
  value: string | null;
  onChange: (subjectId: string | null) => void;
}) {
  const t = useTerms();
  if (!subjects.length) return null;
  return (
    <label className="flex w-full min-w-0 flex-wrap items-center gap-2 text-sm sm:w-auto">
      <span className="font-semibold">{cap(t.subject.one.nom)}</span>
      <select
        className="input min-w-0 max-w-full flex-1 py-2 sm:w-auto sm:flex-none"
        value={value ?? ''}
        onChange={(e) => onChange(e.target.value || null)}
      >
        <option value="">Без {t.subject.one.gen}</option>
        {subjects.map((s) => <option key={s.subject.id} value={s.subject.id}>{s.subject.name}</option>)}
      </select>
    </label>
  );
}
