import { shiftDay, type LessonTime } from '@heroes/shared/schedule';
import { formatDate } from '../../lib/hooks';

/** «305» — «каб. 305» без переноса перед номером, а «Спортзал» и «Онлайн» остаются как есть */
export const roomLabel = (room: string) => (/^\d/.test(room) ? `каб.\u00a0${room}` : room);

const short = (time: string) => time.replace(/^0/, '');

/** «8:30–10:00»; пусто, если звонок этого занятия не задан */
export function timeLabel(times: LessonTime[], lesson: number): string {
  const time = times[lesson - 1];
  return time ? `${short(time.start)}–${short(time.end)}` : '';
}

/** «сегодня», «завтра» или дата */
export function dayName(date: string, today: string): string {
  if (date === today) return 'сегодня';
  return date === shiftDay(today, 1) ? 'завтра' : formatDate(date);
}

const dayMonth = (key: string) => {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' });
};

/** «21–27 декабря», на стыке месяцев «28 декабря – 3 января» */
export function weekTitle(monday: string): string {
  const sunday = shiftDay(monday, 6);
  return monday.slice(0, 7) === sunday.slice(0, 7)
    ? `${Number(monday.slice(8))}–${dayMonth(sunday)}`
    : `${dayMonth(monday)} – ${dayMonth(sunday)}`;
}
