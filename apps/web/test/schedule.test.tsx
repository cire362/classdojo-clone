import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { GroupSchedule, ScheduleSlot, TeacherSchedule } from '../src/lib/api';
import { TermsProvider } from '../src/features/auth';
import { BellsSettings, FamilyWeek, NextLessons, TodayLessons } from '../src/features/schedule';
import { GroupSchedulePage } from '../src/pages/teacher/Schedule';
import { groupData, renderInGroup } from './group-harness';
import { renderApp } from './render';

vi.mock('../src/lib/api', async (orig) => ({ ...(await orig<typeof import('../src/lib/api')>()), api: vi.fn() }));
const api = vi.mocked((await import('../src/lib/api')).api);

/** Четверг 24 декабря 2026 года, нечётная неделя */
const at = (hours: number, minutes = 0, day = 24) => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, day, hours, minutes));
};
beforeEach(() => {
  api.mockReset();
  at(10, 30);
});
afterEach(() => { vi.useRealTimers(); });

const TIMES = [{ start: '08:30', end: '10:00' }, { start: '10:10', end: '11:40' }, { start: '12:10', end: '13:40' }];
const DB = { id: 'db', name: 'Базы данных' };
const ENGLISH = { id: 'en', name: 'Английский язык' };
const slot = (weekday: number, lesson: number, more: Partial<ScheduleSlot> = {}): ScheduleSlot => ({
  id: `${weekday}.${lesson}.${more.week ?? ''}`, weekday, lesson, week: 'EVERY', room: '305', subject: DB, teacher: 'Игорь Ершов', ...more,
});
const college = (ui: React.ReactElement) => <TermsProvider kind="COLLEGE">{ui}</TermsProvider>;

describe('занятия на главной', () => {
  const group = { id: 'g1', name: 'ИС-21' };
  const schedule = (more: Partial<TeacherSchedule> = {}): TeacherSchedule => ({
    times: TIMES, evenFirst: false, markedToday: [{ groupId: 'g1', lesson: 1 }],
    slots: [slot(4, 1), slot(4, 2, { subject: ENGLISH }), slot(4, 3), slot(1, 1)].map((s) => ({ ...s, group })), ...more,
  });

  it('преподавателю: что идёт, что отмечено; начавшееся отмечается одним нажатием', () => {
    renderApp(college(<TodayLessons schedule={schedule()} />));
    expect(screen.getByRole('heading', { name: 'Занятия: сегодня' })).toBeVisible();
    const [first, second, third] = screen.getAllByRole('listitem');
    expect(first).toHaveTextContent('1-е занятие: Базы данных8:30–10:00, каб. 305, ИС-21Отмечено');
    expect(second).toHaveTextContent('Английский языкИдёт10:10–11:40');
    const mark = within(second!).getByRole('link', { name: 'Отметить: ИС-21, Английский язык' });
    expect(mark).toHaveAttribute('href', '/g/g1/attendance?lesson=2');
    expect(within(second!).getAllByRole('link')[0]).toHaveAttribute('href', '/g/g1');
    // Третье ещё не началось
    expect(within(third!).queryByRole('link', { name: /Отметить/ })).not.toBeInTheDocument();
  });

  it('вечером сегодняшние остаются, чтобы доотметить; в свободный день показан следующий учебный', () => {
    at(20);
    const { unmount } = renderApp(college(<TodayLessons schedule={schedule()} />));
    expect(screen.getAllByRole('link', { name: /^Отметить/ })).toHaveLength(2);
    unmount();
    at(9, 0, 27);
    renderApp(college(<TodayLessons schedule={schedule()} />));
    expect(screen.getByRole('heading', { name: 'Занятия: завтра' })).toBeVisible();
    expect(screen.queryByRole('link', { name: /^Отметить/ })).not.toBeInTheDocument();
  });

  it('студенту после последнего звонка — ближайший учебный день с преподавателем', () => {
    const own: GroupSchedule = { times: TIMES, evenFirst: false, slots: [slot(4, 1), slot(4, 2), slot(1, 1, { room: 'Спортзал' })] };
    const { unmount } = renderApp(college(<NextLessons schedule={own} />));
    expect(screen.getByRole('heading', { name: 'Занятия: сегодня' })).toBeVisible();
    expect(screen.getAllByText('Идёт')).toHaveLength(1);
    unmount();
    at(12);
    renderApp(college(<NextLessons schedule={own} />));
    expect(screen.getByRole('heading', { name: 'Занятия: Пн, 28 декабря' })).toBeVisible();
    expect(screen.getByRole('listitem')).toHaveTextContent('8:30–10:00, Спортзал, Игорь Ершов');
  });

  it('без расписания блока нет', () => {
    renderApp(<><TodayLessons schedule={null} /><NextLessons schedule={{ times: [], evenFirst: false, slots: [] }} /></>);
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});

it('неделя листается, чередование уже учтено', async () => {
  api.mockResolvedValue({
    times: TIMES, evenFirst: false, slots: [slot(4, 1, { week: 'ODD' }), slot(4, 1, { week: 'EVEN', subject: ENGLISH })],
  } satisfies GroupSchedule);
  const { user } = renderApp(college(<FamilyWeek path="/parent/children/s1/schedule" />));
  expect(await screen.findByRole('heading', { name: '21–27 декабря' })).toBeVisible();
  expect(api).toHaveBeenCalledWith('GET', '/parent/children/s1/schedule');
  expect(screen.getByText('Нечётная неделя (числитель)')).toBeVisible();
  expect(screen.getByRole('listitem')).toHaveTextContent('Базы данных');
  await user.click(screen.getByRole('button', { name: 'Следующая неделя' }));
  expect(screen.getByRole('heading', { name: '28 декабря – 3 января' })).toBeVisible();
  expect(screen.getByRole('listitem')).toHaveTextContent('Английский язык');
  await user.click(screen.getByRole('button', { name: 'Эта неделя' }));
  expect(screen.getByRole('listitem')).toHaveTextContent('Базы данных');
});

describe('расписание группы', () => {
  const subjects = [DB, ENGLISH].map((subject, i) => ({
    id: `l${i}`, subject, teacher: { id: 't1', name: 'Игорь Ершов' }, mine: true, scheduled: 0,
  }));
  const own = () => ({ ...groupData(), subjects });

  it('создатель вносит занятия подряд: номер сам переходит к следующему свободному', async () => {
    let slots = [slot(1, 1)];
    api.mockImplementation(async (method, _path, body) => {
      if (method === 'POST') slots = [...slots, slot(1, (body as { lesson: number }).lesson, { subject: ENGLISH })];
      return { times: TIMES, evenFirst: false, slots } as never;
    });
    const { user } = renderInGroup(<GroupSchedulePage />, own(), 'schedule');
    await user.click(await screen.findByRole('button', { name: 'Добавить урок: понедельник' }));
    const dialog = within(screen.getByRole('dialog', { name: 'Новый урок' }));
    expect(dialog.getByLabelText('Номер урока')).toHaveDisplayValue('2, 10:10–11:40');
    expect(dialog.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
    await user.selectOptions(dialog.getByLabelText('Предмет'), 'en');
    await user.type(dialog.getByLabelText('Кабинет, если нужен'), ' 212 ');
    await user.click(dialog.getByRole('button', { name: 'Сохранить и добавить ещё' }));
    expect(api).toHaveBeenCalledWith('POST', '/teacher/groups/g1/schedule', {
      weekday: 1, lesson: 2, week: 'EVERY', subjectId: 'en', room: '212',
    });
    expect(await screen.findByText('Добавлено: понедельник, 2-й урок')).toBeInTheDocument();
    expect(dialog.getByLabelText('Номер урока')).toHaveDisplayValue('3, 12:10–13:40');
    expect(dialog.getByLabelText('Предмет')).toHaveDisplayValue('Выберите');
  });

  it('занятое время: ошибка сервера видна, окно и введённое остаются', async () => {
    api.mockImplementation(async (method) => {
      if (method === 'PUT') throw new Error('Это время уже занято: Английский язык');
      return { times: [], evenFirst: false, slots: [slot(1, 1), slot(2, 1, { week: 'ODD' })] } as never;
    });
    const { user } = renderInGroup(<GroupSchedulePage />, own(), 'schedule');
    expect(await screen.findByText('Нечётная неделя (числитель)')).toBeVisible();
    expect(screen.getByText(/администрация ещё не задала звонки/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Изменить: понедельник, 1-й урок, Базы данных' }));
    const dialog = within(screen.getByRole('dialog'));
    await user.selectOptions(dialog.getByLabelText('День недели'), 'Вторник');
    await user.click(dialog.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText('Это время уже занято: Английский язык')).toBeInTheDocument();
    expect(dialog.getByLabelText('День недели')).toHaveDisplayValue('Вторник');
  });

  it('очистка спрашивает подтверждение', async () => {
    api.mockImplementation(async (method) => ({ times: TIMES, evenFirst: false, slots: method === 'DELETE' ? [] : [slot(1, 1)] }) as never);
    const { user } = renderInGroup(<GroupSchedulePage />, own(), 'schedule');
    await user.click(await screen.findByRole('button', { name: 'Очистить расписание' }));
    expect(api).not.toHaveBeenCalledWith('DELETE', expect.anything());
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Очистить' }));
    expect(api).toHaveBeenCalledWith('DELETE', '/teacher/groups/g1/schedule');
    expect(await screen.findByText('Расписания пока нет')).toBeVisible();
  });

  it('соавтор только смотрит, а без предметов создателя ведут в настройки группы', async () => {
    api.mockResolvedValue({ times: TIMES, evenFirst: false, slots: [slot(1, 1)] } as never);
    const { unmount } = renderInGroup(<GroupSchedulePage />, { ...groupData({ isOwner: false }), subjects }, 'schedule');
    expect(await screen.findByRole('heading', { name: 'Понедельник' })).toBeVisible();
    expect(screen.queryByRole('button', { name: /Добавить|Изменить|Очистить|Урок/ })).not.toBeInTheDocument();
    unmount();
    api.mockResolvedValue({ times: [], evenFirst: false, slots: [] } as never);
    renderInGroup(<GroupSchedulePage />, groupData(), 'schedule');
    expect(await screen.findByText(/Сначала назначьте предметы/)).toBeVisible();
    expect(screen.getByRole('link', { name: 'Ученики' })).toHaveAttribute('href', '/g/g1/students');
    expect(screen.queryByRole('button', { name: 'Урок' })).not.toBeInTheDocument();
  });
});

describe('звонки', () => {
  it('следующий звонок считается сам: перемена и такая же длина; чередование сохраняется вместе с ними', async () => {
    api.mockImplementation(async (_m, _p, body) => (body ?? { times: [], evenFirst: false }) as never);
    const { user } = renderApp(college(<BellsSettings canEdit />));
    await user.click(await screen.findByRole('button', { name: '1-е занятие' }));
    await user.click(screen.getByRole('button', { name: '2-е занятие' }));
    expect(screen.getByLabelText('1-е занятие: начало')).toHaveValue('08:30');
    expect(screen.getByLabelText('2-е занятие: начало')).toHaveValue('10:10');
    expect(screen.getByLabelText('2-е занятие: конец')).toHaveValue('11:40');
    expect(screen.getByText(/Сейчас идёт нечётная неделя/)).toBeVisible();
    await user.selectOptions(screen.getByLabelText('Первая учебная неделя сентября'), 'EVEN');
    expect(screen.getByText(/Сейчас идёт чётная неделя/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(api).toHaveBeenCalledWith('PUT', '/admin/bells', { times: TIMES.slice(0, 2), evenFirst: true });
    expect(await screen.findByText('Звонки сохранены')).toBeInTheDocument();
  });

  it('сотрудник администрации только видит звонки', async () => {
    api.mockResolvedValue({ times: TIMES, evenFirst: false } as never);
    renderApp(college(<BellsSettings canEdit={false} />));
    expect((await screen.findAllByRole('listitem'))[2]).toHaveTextContent('3-е занятие12:10–13:40');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });
});
