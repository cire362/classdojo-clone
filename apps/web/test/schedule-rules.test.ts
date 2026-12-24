import { describe, expect, it } from 'vitest';
import {
  hasStarted, isRunning, lessonNow, lessonsOn, lessonToMark, mondayOf, nextStudyDay, shiftDay, weekdayOf, weekOf, type LessonWeek,
} from '@heroes/shared/schedule';
import { dayName, roomLabel, timeLabel, weekTitle } from '../src/features/schedule/labels';

const TIMES = [{ start: '08:30', end: '10:00' }, { start: '10:10', end: '11:40' }, { start: '12:10', end: '13:40' }];
const at = (time: string) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const slot = (weekday: number, lesson: number, week: LessonWeek = 'EVERY') => ({ weekday, lesson, week });

describe('недели', () => {
  it('день недели и понедельник, в том числе через год', () => {
    expect([weekdayOf('2026-12-24'), weekdayOf('2026-12-27')]).toEqual([4, 7]);
    expect(mondayOf('2027-01-03')).toBe('2026-12-28');
    expect(shiftDay('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('чётность считается от первой учебной недели и не сбивается в январе', () => {
    // 1 сентября 2026 года — вторник: первая неделя начинается 31 августа
    expect(['2026-08-31', '2026-09-06', '2026-09-07', '2026-09-14'].map((d) => weekOf(d, false))).toEqual(['ODD', 'ODD', 'EVEN', 'ODD']);
    expect(weekOf('2026-09-01', true)).toBe('EVEN');
    for (let monday = '2026-08-31', i = 0; monday < '2027-08-23'; monday = shiftDay(monday, 7), i++) {
      expect(weekOf(monday, false)).toBe(i % 2 ? 'EVEN' : 'ODD');
    }
    // 1 сентября 2024 года — воскресенье: учёба начинается со 2-го
    expect(['2024-09-02', '2024-09-09'].map((d) => weekOf(d, false))).toEqual(['ODD', 'EVEN']);
  });

  it('занятия дня: свой день и своя неделя, по порядку', () => {
    const slots = [slot(4, 3), slot(4, 1, 'ODD'), slot(4, 1, 'EVEN'), slot(5, 2)];
    // 21 декабря 2026 года начинается 17-я учебная неделя, нечётная
    expect(lessonsOn(slots, '2026-12-24', false)).toEqual([slot(4, 1, 'ODD'), slot(4, 3)]);
    expect(lessonsOn(slots, '2026-12-24', true)).toEqual([slot(4, 1, 'EVEN'), slot(4, 3)]);
    expect(lessonsOn(slots, '2026-12-26', false)).toEqual([]);
  });
});

describe('какое занятие сейчас', () => {
  it('по звонкам: за десять минут до начала уже следующее, на перемене ещё прошлое, вечером последнее', () => {
    const now = (time: string) => lessonToMark([1, 2, 3], TIMES, at(time), []);
    expect(['07:00', '08:30', '09:59', '10:00', '11:50', '12:00', '20:00'].map(now)).toEqual([1, 1, 1, 2, 2, 3, 3]);
    // Уже отмеченное занятие не перескакивает на следующее, пока оно идёт
    expect(lessonToMark([1, 2], TIMES, at('09:00'), [1])).toBe(1);
  });

  it('без звонков: отмечаем первое неотмеченное, а идёт последнее отмеченное', () => {
    expect(lessonToMark([2, 3], [], at('09:00'), [])).toBe(2);
    expect(lessonToMark([2, 3], [], at('09:00'), [2])).toBe(3);
    expect(lessonToMark([2, 3], [], at('09:00'), [2, 3])).toBe(3);
    expect(lessonNow([2, 3], [], at('09:00'), [])).toBe(2);
    expect(lessonNow([2, 3], [], at('09:00'), [2])).toBe(2);
    // Звонок третьего занятия не задан: по часам судить нельзя
    expect(lessonToMark([2, 4], TIMES, at('13:00'), [2])).toBe(4);
  });

  it('за другой день часы не важны, а без занятий подсказывать нечего', () => {
    expect(lessonToMark([1, 2], TIMES, null, [1])).toBe(2);
    expect(lessonToMark([], TIMES, at('09:00'), [])).toBeNull();
    expect(lessonNow([], TIMES, at('09:00'), [])).toBeNull();
  });

  it('началось и идёт: граница — звонок', () => {
    expect([hasStarted(2, TIMES, at('09:59')), hasStarted(2, TIMES, at('10:00')), hasStarted(5, TIMES, 0)]).toEqual([false, true, true]);
    expect([isRunning(1, TIMES, at('09:59')), isRunning(1, TIMES, at('10:00')), isRunning(5, TIMES, 0)]).toEqual([true, false, false]);
  });

  it('ближайший учебный день: сегодня до последнего звонка, потом следующий, с учётом чередования', () => {
    const slots = [slot(4, 1), slot(4, 2), slot(2, 1, 'EVEN')];
    expect(nextStudyDay(slots, TIMES, false, '2026-12-24', at('11:39'))?.date).toBe('2026-12-24');
    // Вторник 29 декабря — уже чётная неделя
    expect(nextStudyDay(slots, TIMES, false, '2026-12-24', at('11:40'))?.date).toBe('2026-12-29');
    expect(nextStudyDay(slots, TIMES, true, '2026-12-24', at('11:40'))?.date).toBe('2026-12-31');
    expect(nextStudyDay([slot(2, 1, 'ODD')], [], false, '2026-12-23', 0)?.date).toBe('2027-01-05');
    expect(nextStudyDay([], TIMES, false, '2026-12-24', 0)).toBeNull();
  });
});

it('подписи: время, кабинет, день и неделя', () => {
  expect([timeLabel(TIMES, 1), timeLabel(TIMES, 4)]).toEqual(['8:30–10:00', '']);
  expect([roomLabel('305а'), roomLabel('Спортзал')]).toEqual(['каб.\u00a0305а', 'Спортзал']);
  expect(['2026-12-24', '2026-12-25', '2026-12-28'].map((d) => dayName(d, '2026-12-24'))).toEqual(['сегодня', 'завтра', 'Пн, 28 декабря']);
  expect([weekTitle('2026-12-21'), weekTitle('2026-12-28')]).toEqual(['21–27 декабря', '28 декабря – 3 января']);
});
