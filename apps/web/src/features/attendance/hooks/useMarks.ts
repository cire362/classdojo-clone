import { useMemo, useState } from 'react';
import { isPresent, noteOf, statusOf, type AttendanceNote, type MarkStatus } from '@heroes/shared/attendance';

interface SavedMarks {
  presentStudentIds: string[];
  notes: Record<string, AttendanceNote>;
}

/** Отметки списка: кто пришёл, кто опоздал и почему нет остальных. Общие для группы и потока */
export function useMarks() {
  const [marks, setMarks] = useState<ReadonlyMap<string, MarkStatus>>(new Map());
  const present = useMemo(() => [...marks].filter(([, status]) => isPresent(status)).map(([id]) => id), [marks]);
  const statusFor = (id: string): MarkStatus => marks.get(id) ?? 'ABSENT';

  /** Переводит всех в «пришли» или «не пришли»: опоздания и причины тех, кого это не касается, остаются */
  const setAll = (ids: string[], here: boolean) =>
    setMarks((prev) => new Map(ids.map((id) => {
      const status = prev.get(id) ?? 'ABSENT';
      return [id, isPresent(status) === here ? status : here ? 'PRESENT' : 'ABSENT'];
    })));

  return {
    present,
    statusFor,
    setAll,
    set: (id: string, status: MarkStatus) => setMarks((prev) => new Map(prev).set(id, status)),
    /** Подставляет прежнюю отметку; без неё все присутствуют */
    restore: (ids: string[], saved: SavedMarks | null) => {
      const here = new Set(saved?.presentStudentIds);
      setMarks(new Map(ids.map((id) => [
        id, saved ? statusOf({ present: here.has(id), note: saved.notes[id] ?? null }) : 'PRESENT',
      ])));
    },
    /** Поля запроса на сохранение */
    body: () => ({
      presentStudentIds: present,
      notes: Object.fromEntries([...marks].flatMap(([id, status]) => {
        const note = noteOf(status);
        return note ? [[id, note]] : [];
      })),
    }),
  };
}
