import { beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import { AttendancePage } from '../src/pages/teacher/Attendance';
import type { AttendanceDay, LessonSubject } from '../src/lib/api';
import { dateKey } from '../src/lib/hooks';
import { rememberSubject } from '../src/lib/subject';
import { groupData, renderInGroup } from './group-harness';

vi.mock('../src/lib/api', async (orig) => ({ ...(await orig<typeof import('../src/lib/api')>()), api: vi.fn() }));
const { api } = await import('../src/lib/api');

let day: AttendanceDay;

beforeEach(() => {
  localStorage.clear();
  day = { date: '', lesson: 1, scheduled: [], lessons: [], session: null };
  vi.mocked(api).mockImplementation(async (method: string, path: string) => {
    if (method === 'GET' && path.startsWith('/teacher/groups/g1/attendance?date=')) {
      const date = new URLSearchParams(path.split('?')[1]).get('date')!;
      return { ...day, date };
    }
    if (method === 'POST' && path === '/teacher/groups/g1/attendance') return { ok: true };
    throw new Error(`unexpected ${method} ${path}`);
  });
});

const lastSave = () =>
  vi.mocked(api).mock.calls.filter(([m, p]) => m === 'POST' && p === '/teacher/groups/g1/attendance').at(-1)?.[2] as {
    presentStudentIds: string[];
    notes: Record<string, string>;
    lesson: number;
    peopleOnPhoto: number | null;
    subjectId?: string | null;
  };
const DB: LessonSubject = { id: 'l1', subject: { id: 'db', name: 'Базы данных' }, teacher: { id: 't1', name: 'Игорь Ершов' }, mine: true, scheduled: 0 };
const ENGLISH: LessonSubject = { ...DB, id: 'l2', subject: { id: 'en', name: 'Английский язык' }, mine: false };
const withSubjects = () => ({ ...groupData(), subjects: [DB, ENGLISH] });
const marked = (subject: { id: string; name: string } | null): AttendanceDay => ({
  date: '', lesson: 1, scheduled: [], lessons: [{ lesson: 1, presentCount: 2, studentsTotal: 2, peopleOnPhoto: null }],
  session: {
    subject, peopleOnPhoto: null, subtractedTeacher: false, presentStudentIds: ['s1', 's2'], markedStudentIds: ['s1', 's2'], notes: {},
  },
});
const picker = () => screen.getByRole('combobox', { name: 'Предмет' });
const review = async (data = withSubjects()) => {
  const page = renderInGroup(<AttendancePage />, data, 'attendance');
  await page.user.click(await screen.findByRole('button', { name: 'Без фото' }));
  return page;
};
const save = async (user: Awaited<ReturnType<typeof review>>['user']) => {
  await user.click(screen.getByRole('button', { name: 'Сохранить' }));
  await screen.findByText(/сохранена/);
};

describe('дисциплина отметки', () => {
  it('единственная своя дисциплина уже выбрана и уходит с новой отметкой', async () => {
    const { user } = await review();
    expect(picker()).toHaveDisplayValue('Базы данных');
    await save(user);
    expect(lastSave().subjectId).toBe('db');
  });

  it('выбор в новой отметке запоминается для занятия; «Без дисциплины» не отправляет ничего', async () => {
    const { user, unmount } = await review();
    await user.selectOptions(picker(), 'Без предмета');
    await save(user);
    expect(lastSave()).not.toHaveProperty('subjectId');
    unmount();
    await review();
    expect(picker()).toHaveDisplayValue('Без предмета');
  });

  it('чужая отметка остаётся при своей дисциплине, а исправленная меняет только себя', async () => {
    day = marked(ENGLISH.subject);
    const { user, unmount } = await review();
    expect(picker()).toHaveDisplayValue('Английский язык');
    await save(user);
    expect(lastSave()).not.toHaveProperty('subjectId');
    await user.click(screen.getByRole('button', { name: 'Отметить заново' }));
    expect(screen.getByText(/уже отмечено \(Английский язык\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Без фото' }));
    await user.selectOptions(picker(), 'Без предмета');
    await save(user);
    expect(lastSave().subjectId).toBeNull();
    unmount();
    day = { date: '', lesson: 1, scheduled: [], lessons: [], session: null };
    await review();
    expect(picker()).toHaveDisplayValue('Базы данных');
  });

  it('дисциплину, убранную из группы, отметка показывает, но заново не отправляет', async () => {
    day = marked({ id: 'old', name: 'История' });
    const { user } = await review({ ...groupData(), subjects: [] });
    expect(picker()).toHaveDisplayValue('История');
    await save(user);
    expect(lastSave()).not.toHaveProperty('subjectId');
  });

  it('у группы без дисциплин выбора нет', async () => {
    await review(groupData());
    expect(screen.queryByRole('combobox', { name: 'Предмет' })).not.toBeInTheDocument();
  });
});

describe('отметка по расписанию', () => {
  const plan = [{ lesson: 1, subject: DB.subject, room: '' }, { lesson: 2, subject: ENGLISH.subject, room: '212' }];

  it('занятия дня уже перечислены, открыто нужное, его дисциплина уходит с отметкой', async () => {
    day = { date: '', lesson: 2, scheduled: plan, lessons: [], session: null };
    const { user } = renderInGroup(<AttendancePage />, withSubjects(), 'attendance');
    expect(await screen.findByRole('button', { name: /^1-й урок\s*Базы данных/ })).toHaveAttribute('aria-pressed', 'false');
    expect(screen.getByRole('button', { name: /^2-й урок\s*Английский язык/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/Каждый отмеченный получит \+1 за посещение/)).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Без фото' }));
    expect(picker()).toHaveDisplayValue('Английский язык');
    await save(user);
    expect(lastSave()).toMatchObject({ lesson: 2, subjectId: 'en' });
  });

  it('выбор с экрана занятия остаётся за своим занятием', async () => {
    rememberSubject('g1', null, 2);
    day = { date: '', lesson: 1, scheduled: plan, lessons: [], session: null };
    const { user } = await review();
    expect(picker()).toHaveDisplayValue('Базы данных');
    await user.click(screen.getByRole('button', { name: 'Отмена' }));
    day = { ...day, lesson: 2 };
    await user.click(screen.getByRole('button', { name: /^2-й урок/ }));
    await user.click(screen.getByRole('button', { name: 'Без фото' }));
    expect(picker()).toHaveDisplayValue('Без предмета');
  });

  it('за вчера дисциплина строго по расписанию, сегодняшняя замена не мешает', async () => {
    rememberSubject('g1', null, 2);
    day = { date: '', lesson: 2, scheduled: plan, lessons: [], session: null };
    const { user } = renderInGroup(<AttendancePage />, withSubjects(), 'attendance');
    await user.click(await screen.findByRole('button', { name: 'Вчера' }));
    await user.click(await screen.findByRole('button', { name: 'Без фото' }));
    expect(picker()).toHaveDisplayValue('Английский язык');
  });
});

describe('отметка посещаемости', () => {
  it('опоздание и причины: выбор в строке меняет присутствие и уходит на сервер, переключатель снимает уточнение', async () => {
    const { user } = renderInGroup(<AttendancePage />, groupData(), 'attendance');
    await user.click(await screen.findByRole('button', { name: 'Без фото' }));
    const [masha, petya] = ['Маша Иванова', 'Петя Смирнов'].map((name) => screen.getByRole('combobox', { name: `Отметка: ${name}` }));
    await user.selectOptions(masha!, 'опоздал');
    await user.selectOptions(petya!, 'болеет');
    expect(screen.getByRole('heading', { name: 'Отмечено 1 из 2' })).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Маша Иванова присутствует' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Петя Смирнов присутствует' })).not.toBeChecked();

    // «Все» возвращает отсутствующих, но не стирает опоздание
    await user.click(screen.getByRole('button', { name: 'Все' }));
    expect(masha).toHaveValue('LATE');
    expect(petya).toHaveValue('PRESENT');
    await user.selectOptions(petya!, 'уважительная причина');
    await user.click(screen.getByRole('checkbox', { name: 'Маша Иванова присутствует' }));
    expect(masha).toHaveValue('ABSENT');
    await user.selectOptions(masha!, 'опоздал');
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText(/сохранена/)).toBeInTheDocument();
    expect(lastSave()).toMatchObject({ presentStudentIds: ['s1'], notes: { s1: 'LATE', s2: 'EXCUSED' } });
  });

  it('повторная отметка подставляет прежние опоздания и причины', async () => {
    day = {
      date: '', lesson: 1, scheduled: [], lessons: [{ lesson: 1, presentCount: 1, studentsTotal: 2, peopleOnPhoto: null }],
      session: {
        subject: null, peopleOnPhoto: null, subtractedTeacher: false, presentStudentIds: ['s2'], markedStudentIds: ['s1', 's2'],
        notes: { s1: 'SICK', s2: 'LATE' },
      },
    };
    const { user } = renderInGroup(<AttendancePage />, groupData(), 'attendance');
    await screen.findByText(/уже отмечено/);
    await user.click(screen.getByRole('button', { name: 'Без фото' }));
    expect(await screen.findByRole('combobox', { name: 'Отметка: Маша Иванова' })).toHaveValue('SICK');
    expect(screen.getByRole('combobox', { name: 'Отметка: Петя Смирнов' })).toHaveValue('LATE');
  });

  it('без фото: по умолчанию все присутствуют, снятая отметка уходит на сервер', async () => {
    const { user } = renderInGroup(<AttendancePage />, groupData(), 'attendance');
    await user.click(await screen.findByRole('button', { name: 'Без фото' }));
    expect(screen.getByRole('heading', { name: 'Отмечено 2 из 2' })).toBeInTheDocument();
    await user.click(screen.getByText('Петя Смирнов'));
    expect(screen.getByRole('heading', { name: 'Отмечено 1 из 2' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText(/Посещаемость.*сохранена/)).toBeInTheDocument();
    expect(lastSave()).toMatchObject({ presentStudentIds: ['s1'], lesson: 1, peopleOnPhoto: null });
  });

  it('повторная отметка дня подставляет прежнюю и предлагает «Ещё урок»', async () => {
    day = {
      date: '',
      lesson: 1,
      scheduled: [],
      lessons: [{ lesson: 1, presentCount: 1, studentsTotal: 2, peopleOnPhoto: 2 }],
      session: {
        subject: null, peopleOnPhoto: 2, subtractedTeacher: true, presentStudentIds: ['s2'], markedStudentIds: ['s1', 's2'], notes: {},
      },
    };
    const { user } = renderInGroup(<AttendancePage />, groupData(), 'attendance');
    expect(await screen.findByText(/уже отмечено: были 1 из 2/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Ещё урок/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Без фото' }));
    expect(screen.getByRole('heading', { name: 'Отмечено 1 из 2' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Сохранить' }));
    expect(await screen.findByText(/сохранена/)).toBeInTheDocument();
    expect(lastSave()).toMatchObject({ presentStudentIds: ['s2'], lesson: 1 });
  });

  it('прежняя отметка ещё загружается: сверка дожидается её, а не ставит «все пришли»', async () => {
    let answer!: (day: AttendanceDay) => void;
    vi.mocked(api).mockImplementation(() => new Promise((resolve) => { answer = resolve as typeof answer; }));
    const { user } = renderInGroup(<AttendancePage />, groupData(), 'attendance');
    await user.click(await screen.findByRole('button', { name: 'Без фото' }));
    expect(screen.queryByRole('heading', { name: /Отмечено/ })).not.toBeInTheDocument();
    const session = {
      subject: null, peopleOnPhoto: null, subtractedTeacher: false, presentStudentIds: ['s2'], markedStudentIds: ['s1', 's2'], notes: {},
    };
    await act(async () => answer({ date: dateKey(), lesson: 1, scheduled: [], lessons: [], session }));
    expect(await screen.findByRole('heading', { name: 'Отмечено 1 из 2' })).toBeInTheDocument();
  });

  it('прежняя отметка не загрузилась: сверка не открывается, видна причина', async () => {
    vi.mocked(api).mockRejectedValue(new Error('Нет связи с сервером'));
    const { user } = renderInGroup(<AttendancePage />, groupData(), 'attendance');
    expect(await screen.findByText('Нет связи с сервером')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Без фото' }));
    expect(await screen.findByText('Нет связи с сервером')).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /Отмечено/ })).not.toBeInTheDocument();
  });

  it('архивная группа: отмечать нельзя', async () => {
    renderInGroup(<AttendancePage />, groupData({ archivedAt: '2026-06-01T00:00:00.000Z' }), 'attendance');
    expect(screen.getByText(/Группа в архиве, отмечать посещаемость нельзя/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Без фото' })).not.toBeInTheDocument();
  });
});
