/**
 * Расписание группы: дни недели, чередование недель и звонки. Одни правила для сервера и клиента, чтобы «сейчас идёт»
 * на главной и подставленное в отметку занятие не разошлись. Даты — ключи «ГГГГ-ММ-ДД», время — «ЧЧ:ММ»
 */

/** Занятий в день: столько же номеров у отметки посещаемости */
export const LESSONS_PER_DAY = 8;

export const WEEKDAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'] as const;

/** Каждую неделю, по нечётным (числитель) или по чётным (знаменатель) */
export const LESSON_WEEKS = ['EVERY', 'ODD', 'EVEN'] as const;
export type LessonWeek = (typeof LESSON_WEEKS)[number];
export type WeekKind = Exclude<LessonWeek, 'EVERY'>;

export const WEEK_LABELS: Record<LessonWeek, string> = {
  EVERY: 'каждую неделю',
  ODD: 'нечётная неделя (числитель)',
  EVEN: 'чётная неделя (знаменатель)',
};

export interface LessonTime {
  start: string;
  end: string;
}

/** weekday: 1 — понедельник, 7 — воскресенье */
export interface WeeklyLesson {
  weekday: number;
  lesson: number;
  week: LessonWeek;
}

const DAY = 24 * 3600 * 1000;
/** За сколько минут до звонка следующее занятие считается текущим: преподаватель уже в кабинете */
const EARLY = 10;

// Считаем в UTC: переход на летнее время не сдвигает дни
const utc = (key: string) => Date.parse(`${key}T00:00:00Z`);
const keyOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);

export const weekdayOf = (key: string) => ((new Date(utc(key)).getUTCDay() + 6) % 7) + 1;

export const shiftDay = (key: string, days: number) => keyOf(utc(key) + days * DAY);

export const mondayOf = (key: string) => shiftDay(key, 1 - weekdayOf(key));

/** Первая учебная неделя: с 1 сентября, а если это воскресенье — со следующего дня */
const firstMonday = (year: number) => {
  const start = `${year}-09-01`;
  return mondayOf(weekdayOf(start) === 7 ? shiftDay(start, 1) : start);
};

/** Недели чередуются с первой учебной; evenFirst — в учреждении она считается чётной */
export function weekOf(key: string, evenFirst: boolean): WeekKind {
  const monday = mondayOf(key);
  const year = Number(monday.slice(0, 4));
  const start = monday >= firstMonday(year) ? firstMonday(year) : firstMonday(year - 1);
  const odd = Math.round((utc(monday) - utc(start)) / (7 * DAY)) % 2 === 0;
  return odd !== evenFirst ? 'ODD' : 'EVEN';
}

/** Занятия этого дня по порядку */
export function lessonsOn<T extends WeeklyLesson>(slots: T[], key: string, evenFirst: boolean): T[] {
  const weekday = weekdayOf(key);
  const week = weekOf(key, evenFirst);
  return slots.filter((s) => s.weekday === weekday && (s.week === 'EVERY' || s.week === week)).sort((a, b) => a.lesson - b.lesson);
}

export const toMinutes = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));

/** Идущее по звонкам занятие, на перемене — прошедшее, до первого звонка — первое. null, если звонки заданы не для всех */
function byBells(lessons: number[], times: LessonTime[], now: number | null): number | null {
  if (now === null || !lessons.length || lessons.some((n) => !times[n - 1])) return null;
  return lessons.filter((n) => toMinutes(times[n - 1].start) - EARLY <= now).at(-1) ?? lessons[0];
}

/** Какое занятие отмечать. now — минуты от полуночи, null — день не сегодняшний; без звонков — первое неотмеченное */
export function lessonToMark(lessons: number[], times: LessonTime[], now: number | null, marked: number[]): number | null {
  return byBells(lessons, times, now) ?? lessons.find((n) => !marked.includes(n)) ?? lessons.at(-1) ?? null;
}

/** Какое занятие идёт сегодня; без звонков — последнее отмеченное, а до первой отметки первое */
export function lessonNow(lessons: number[], times: LessonTime[], now: number, marked: number[]): number | null {
  return byBells(lessons, times, now) ?? lessons.filter((n) => marked.includes(n)).at(-1) ?? lessons[0] ?? null;
}

/** Сегодня, пока занятия не кончились, иначе ближайший день с занятиями. Двух недель хватает и при чередовании */
export function nextStudyDay<T extends WeeklyLesson>(
  slots: T[], times: LessonTime[], evenFirst: boolean, today: string, now: number,
): { date: string; lessons: T[] } | null {
  for (let i = 0; i <= 14; i++) {
    const date = shiftDay(today, i);
    const lessons = lessonsOn(slots, date, evenFirst);
    const last = lessons.at(-1);
    const end = last && times[last.lesson - 1]?.end;
    if (last && (i > 0 || !end || now < toMinutes(end))) return { date, lessons };
  }
  return null;
}

/** Занятие уже можно отмечать: скоро звонок, идёт или прошло. Без звонков — в любое время дня */
export const hasStarted = (lesson: number, times: LessonTime[], now: number) =>
  !times[lesson - 1] || toMinutes(times[lesson - 1].start) - EARLY <= now;

export function isRunning(lesson: number, times: LessonTime[], now: number): boolean {
  const time = times[lesson - 1];
  return !!time && toMinutes(time.start) <= now && now < toMinutes(time.end);
}
