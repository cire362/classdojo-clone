import { Link } from 'react-router-dom';
import { hasStarted, isRunning, lessonsOn, nextStudyDay } from '@heroes/shared/schedule';
import { cap } from '@heroes/shared/terms';
import type { GroupSchedule, TeacherSchedule } from '../../../lib/api';
import { useTerms } from '../../auth';
import { useNow } from '../hooks/useNow';
import { dayName } from '../labels';
import { LessonRow } from './LessonRow';

const Running = () => <span className="chip bg-accent text-xs text-on-accent">Идёт</span>;

function Title({ date, today }: { date: string; today: string }) {
  const t = useTerms();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 id="day-lessons" className="text-lg">{cap(t.lesson.many.nom)}: {dayName(date, today)}</h2>
      <Link to="/schedule" className="btn btn-secondary btn-sm">Вся неделя</Link>
    </div>
  );
}

/**
 * Занятия преподавателя на главной: группа открывается одним нажатием, начавшееся занятие можно отметить.
 * Сегодняшние видны до конца дня, чтобы доотметить пропущенное; без расписания блока нет
 */
export function TodayLessons({ schedule }: { schedule: TeacherSchedule | null }) {
  const { today, now } = useNow();
  if (!schedule?.slots.length) return null;
  const { slots, times, evenFirst, markedToday } = schedule;
  const todays = lessonsOn(slots, today, evenFirst);
  const day = todays.length ? { date: today, lessons: todays } : nextStudyDay(slots, times, evenFirst, today, now);
  if (!day) return null;
  const isToday = day.date === today;
  return (
    <section className="max-w-3xl space-y-3" aria-labelledby="day-lessons">
      <Title date={day.date} today={today} />
      <ul className="card divide-y divide-line overflow-hidden">
        {day.lessons.map((slot) => {
          const marked = isToday && markedToday.some((m) => m.groupId === slot.group.id && m.lesson === slot.lesson);
          return (
            <LessonRow
              key={slot.id}
              slot={slot}
              times={times}
              who={slot.group.name}
              to={`/g/${slot.group.id}`}
              badge={isToday && isRunning(slot.lesson, times, now) && <Running />}
            >
              {marked && <span className="chip bg-plus-bg text-plus">Отмечено</span>}
              {isToday && !marked && hasStarted(slot.lesson, times, now) && (
                <Link
                  to={`/g/${slot.group.id}/attendance?lesson=${slot.lesson}`}
                  className="btn btn-secondary btn-sm shrink-0"
                  aria-label={`Отметить: ${slot.group.name}, ${slot.subject.name}`}
                >
                  Отметить
                </Link>
              )}
            </LessonRow>
          );
        })}
      </ul>
    </section>
  );
}

/** Занятия студента на главной: сегодняшние, пока не кончатся, затем ближайший учебный день */
export function NextLessons({ schedule }: { schedule: GroupSchedule | null }) {
  const { today, now } = useNow();
  if (!schedule?.slots.length) return null;
  const { slots, times, evenFirst } = schedule;
  const day = nextStudyDay(slots, times, evenFirst, today, now);
  if (!day) return null;
  return (
    <section className="max-w-2xl space-y-3" aria-labelledby="day-lessons">
      <Title date={day.date} today={today} />
      <ul className="card divide-y divide-line overflow-hidden">
        {day.lessons.map((slot) => (
          <LessonRow
            key={slot.id}
            slot={slot}
            times={times}
            who={slot.teacher}
            badge={day.date === today && isRunning(slot.lesson, times, now) && <Running />}
          />
        ))}
      </ul>
    </section>
  );
}
