import { act, fireEvent, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TermsProvider } from '../src/features/auth';
import { AdminSubjects, GroupSubjects, SubjectSummaryTable } from '../src/features/subjects';
import { LessonPage } from '../src/pages/teacher/Lesson';
import type { GroupSubject, LessonSubject, Subject } from '../src/lib/api';
import { currentSubject, rememberSubject } from '../src/lib/subject';
import { groupData, renderInGroup } from './group-harness';
import { renderApp } from './render';

vi.mock('../src/lib/api', async (orig) => ({ ...(await orig<typeof import('../src/lib/api')>()), api: vi.fn() }));
const api = vi.mocked((await import('../src/lib/api')).api);
beforeEach(() => {
  api.mockReset();
  localStorage.clear();
});

const PHYSICS: GroupSubject = {
  id: 'l1', subject: { id: 'phys', name: 'Физика' }, teacher: { id: 't2', name: 'Ольга Петровна' }, scheduled: 0,
};
const CATALOG: Subject[] = [{ id: 'phys', name: 'Физика', groups: 1 }];

it('на уроке выбирается дисциплина: баллы уходят с ней, выбор запоминается для группы', async () => {
  api.mockImplementation(async (_m, _p, body) => {
    const { studentIds } = body as { studentIds: string[] };
    const summaries = Object.fromEntries(studentIds.map((id) => [id, { todayEarned: 2, totalEarned: 6, level: 1 }]));
    return { value: 2, eventIds: ['e1'], summaries } as never;
  });
  const data = { ...groupData(), subjects: [{ ...PHYSICS, mine: false }] };
  const { user, unmount } = renderInGroup(<LessonPage />, data);
  const picker = screen.getByLabelText('Предмет');
  expect(picker).toHaveDisplayValue('Без предмета');
  await user.selectOptions(picker, 'Физика');
  await user.click(screen.getByRole('button', { name: /^Маша Иванова/ }));
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Отличная работа/ }));
  expect(api).toHaveBeenCalledWith('POST', '/teacher/groups/g1/points', { studentIds: ['s1'], reasonId: 'r1', subjectId: 'phys' });
  unmount();
  renderInGroup(<LessonPage />, data);
  expect(screen.getByLabelText('Предмет')).toHaveDisplayValue('Физика');
});

const lessonSubjects = (...mine: boolean[]): LessonSubject[] => mine.map((own, i) => ({
  ...PHYSICS, id: `l${i}`, subject: [{ id: 'phys', name: 'Физика' }, { id: 'math', name: 'Математика' }][i], mine: own,
}));

it('единственная своя дисциплина выбрана на уроке сразу, баллы уходят с ней', async () => {
  api.mockResolvedValue({ value: 2, eventIds: ['e1'], summaries: {} } as never);
  const { user } = renderInGroup(<LessonPage />, { ...groupData(), subjects: lessonSubjects(false, true) });
  expect(screen.getByLabelText('Предмет')).toHaveDisplayValue('Математика');
  await user.click(screen.getByRole('button', { name: /^Маша Иванова/ }));
  await user.click(within(await screen.findByRole('dialog')).getByRole('button', { name: /Отличная работа/ }));
  expect(api).toHaveBeenCalledWith('POST', '/teacher/groups/g1/points', { studentIds: ['s1'], reasonId: 'r1', subjectId: 'math' });
});

describe('какая дисциплина подставляется', () => {
  afterEach(() => { vi.useRealTimers(); });
  const on = (day: number) => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, day, 10));
  };

  it('ведёт одну: замена и «без дисциплины» действуют до конца дня, завтра снова своя', () => {
    const subjects = lessonSubjects(false, true);
    on(21);
    expect(currentSubject('g1', subjects)).toBe('math');
    rememberSubject('g1', 'phys');
    expect(currentSubject('g1', subjects)).toBe('phys');
    rememberSubject('g1', null);
    expect(currentSubject('g1', subjects)).toBeNull();
    expect(currentSubject('g2', subjects)).toBe('math');
    on(22);
    expect(currentSubject('g1', subjects)).toBe('math');
  });

  it('ведёт несколько или ни одной: действует последний выбор, без него — ничего', () => {
    for (const subjects of [lessonSubjects(true, true), lessonSubjects(false, false)]) {
      localStorage.clear();
      on(21);
      expect(currentSubject('g1', subjects)).toBeNull();
      rememberSubject('g1', 'phys');
      on(23);
      expect(currentSubject('g1', subjects)).toBe('phys');
      expect(currentSubject('g1', subjects.slice(1))).toBe(subjects[0].mine ? 'math' : null);
    }
  });

  it('прежняя запись без дня читается: одна своя важнее её, без своей она остаётся', () => {
    localStorage.setItem('heroes:subject:g1', 'phys');
    expect(currentSubject('g1', lessonSubjects(false, true))).toBe('math');
    expect(currentSubject('g1', lessonSubjects(false, false))).toBe('phys');
  });
});

describe('дисциплина по расписанию', () => {
  afterEach(() => { vi.useRealTimers(); });
  const now = (lesson: number, id: string) => ({ lesson, subject: { id, name: id }, room: '' });

  it('важнее единственной своей; замена действует на это занятие, следующее снова по расписанию', () => {
    const subjects = lessonSubjects(true, true);
    expect(currentSubject('g1', subjects, now(1, 'math'))).toBe('math');
    rememberSubject('g1', 'phys', 1);
    expect(currentSubject('g1', subjects, now(1, 'math'))).toBe('phys');
    expect(currentSubject('g1', subjects, now(2, 'math'))).toBe('math');
    rememberSubject('g1', null, 2);
    expect(currentSubject('g1', subjects, now(2, 'math'))).toBeNull();
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(Date.now() + 7 * 24 * 3600 * 1000);
    expect(currentSubject('g1', subjects, now(2, 'math'))).toBe('math');
  });

  it('стоит на экране урока сразу, а когда начался следующий урок, меняется сама', async () => {
    const data = { ...groupData(), subjects: lessonSubjects(true, true), lessonNow: now(1, 'math') };
    const { user, unmount } = renderInGroup(<LessonPage />, data);
    expect(screen.getByLabelText('Предмет')).toHaveDisplayValue('Математика');
    await user.selectOptions(screen.getByLabelText('Предмет'), 'Физика');
    unmount();
    const same = renderInGroup(<LessonPage />, data);
    expect(screen.getByLabelText('Предмет')).toHaveDisplayValue('Физика');
    same.unmount();
    renderInGroup(<LessonPage />, { ...data, lessonNow: now(2, 'math') });
    expect(screen.getByLabelText('Предмет')).toHaveDisplayValue('Математика');
  });
});

it('дисциплина из расписания убирается со второго нажатия', async () => {
  api.mockResolvedValue([] as never);
  const { user } = renderApp(
    <TermsProvider kind="COLLEGE">
      <GroupSubjects groupId="g1" subjects={[{ ...PHYSICS, scheduled: 3 }]} canEdit onChange={async () => {}} />
    </TermsProvider>,
  );
  await user.click(screen.getByRole('button', { name: 'Убрать «Физика»' }));
  expect(screen.getByRole('alert')).toHaveTextContent('Из расписания уйдут 3 занятия.');
  await user.click(screen.getByRole('button', { name: 'Оставить' }));
  expect(api).not.toHaveBeenCalledWith('DELETE', expect.anything());
  await user.click(screen.getByRole('button', { name: 'Убрать «Физика»' }));
  await user.click(screen.getByRole('button', { name: 'Убрать вместе с ними' }));
  expect(api).toHaveBeenCalledWith('DELETE', '/teacher/groups/g1/subjects/l1');
});

it('без дисциплин у группы выбора на уроке нет', () => {
  renderInGroup(<LessonPage />, groupData());
  expect(screen.queryByLabelText('Предмет')).not.toBeInTheDocument();
});

it('создатель группы заводит новую дисциплину и назначает преподавателя', async () => {
  api.mockImplementation(async (method, path) => {
    if (path === '/teacher/school-teachers') return [{ id: 't2', name: 'Ольга Петровна' }] as never;
    if (path === '/teacher/subjects') return (method === 'GET' ? [] : CATALOG) as never;
    return [PHYSICS] as never;
  });
  const onChange = vi.fn(async () => {});
  renderApp(
    <TermsProvider kind="COLLEGE">
      <GroupSubjects groupId="g1" subjects={[]} canEdit onChange={onChange} />
    </TermsProvider>,
  );
  expect(screen.getByText('Дисциплины не назначены: баллы и занятия идут без них.')).toBeVisible();
  await screen.findByRole('option', { name: 'Ольга Петровна' });
  fireEvent.change(screen.getByLabelText('Дисциплина'), { target: { value: '__new' } });
  fireEvent.change(screen.getByLabelText('Название дисциплины'), { target: { value: ' Физика ' } });
  fireEvent.change(screen.getByLabelText('Преподаватель'), { target: { value: 't2' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Назначить' })));
  expect(api).toHaveBeenCalledWith('POST', '/teacher/subjects', { name: 'Физика' });
  expect(api).toHaveBeenCalledWith('POST', '/teacher/groups/g1/subjects', { subjectId: 'phys', teacherId: 't2' });
  expect(onChange).toHaveBeenCalled();
});

it('соавтор видит дисциплины группы, но не меняет их', () => {
  renderApp(
    <TermsProvider kind="UNIVERSITY">
      <GroupSubjects groupId="g1" subjects={[PHYSICS]} canEdit={false} onChange={async () => {}} />
    </TermsProvider>,
  );
  expect(within(screen.getByRole('list', { name: 'Дисциплины' })).getByText('Ольга Петровна')).toBeVisible();
  expect(screen.queryByRole('button', { name: 'Убрать «Физика»' })).not.toBeInTheDocument();
  expect(api).not.toHaveBeenCalled();
});

it('сводка по дисциплинам: уроки, посещаемость, плюсы и минусы', async () => {
  api.mockResolvedValue([
    { subject: { id: 'phys', name: 'Физика' }, lessons: 3, attendance: 0.75, earned: 12, lost: 2 },
    { subject: null, lessons: 0, attendance: null, earned: 1, lost: 0 },
  ] as never);
  renderApp(
    <TermsProvider kind="COLLEGE">
      <SubjectSummaryTable groupId="g1" from="2026-11-02" to="2026-11-08" />
    </TermsProvider>,
  );
  expect(await screen.findByRole('heading', { name: 'По дисциплинам' })).toBeVisible();
  const [, physics, none] = await screen.findAllByRole('row');
  expect(physics).toHaveTextContent('Физика375%+12−2');
  expect(none).toHaveTextContent('Без дисциплины0—+1−0');
  expect(api).toHaveBeenCalledWith('GET', '/teacher/groups/g1/subjects/summary?from=2026-11-02&to=2026-11-08');
});

it('администрация школы ведёт каталог предметов', async () => {
  api.mockImplementation(async (method) => (method === 'GET' ? CATALOG : [...CATALOG, { id: 'chem', name: 'Химия', groups: 0 }]) as never);
  renderApp(<AdminSubjects canEdit />);
  expect(await screen.findByRole('heading', { name: 'Предметы' })).toBeVisible();
  expect(screen.getByText('1 группа')).toBeVisible();
  fireEvent.change(screen.getByLabelText('Новая запись'), { target: { value: 'Химия' } });
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Добавить' })));
  expect(api).toHaveBeenCalledWith('POST', '/admin/subjects', { name: 'Химия' });
  expect(await screen.findByText('Химия')).toBeVisible();
});
