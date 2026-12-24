import { screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { beforeEach, expect, it, vi } from 'vitest';
import { nthLesson, TERMS, type InstitutionKind } from '@heroes/shared/terms';
import { TermsProvider } from '../src/features/auth';
import { AttendanceFlow } from '../src/features/attendance/components/AttendanceFlow';
import { GroupCalendar } from '../src/features/calendar/components/GroupCalendar';
import { MessageThreads } from '../src/features/messages/components/MessageThreads';
import { GroupShell } from '../src/features/groups';
import { MyWorks } from '../src/features/works';
import { dateKey } from '../src/lib/hooks';
import { groupData, renderInGroup } from './group-harness';
import { renderApp } from './render';

vi.mock('../src/lib/api', async (orig) => ({ ...(await orig<typeof import('../src/lib/api')>()), api: vi.fn() }));
const CURATOR = [{ teacherId: 't1', teacher: 'Анна Сергеевна', subjectId: null, subject: null, curator: true }];
const api = vi.mocked((await import('../src/lib/api')).api);
beforeEach(() => {
  api.mockReset();
  api.mockImplementation(async (_, path) =>
    (path === '/student/works/recipients' ? CURATOR : path.includes('/events?') ? { events: [], deadlines: [] } : []) as never);
});

const works = (kind: InstitutionKind) => renderApp(<TermsProvider kind={kind}><MyWorks /></TermsProvider>);

it('студент колледжа сдаёт доклады и проекты: без рисования, поделок и родителей', async () => {
  works('COLLEGE');
  expect(await screen.findByText('Отправьте доклад, проект или отчёт: после проверки работа появится в портфолио.')).toBeVisible();
  expect(screen.getByText('После проверки работа попадёт в портфолио.')).toBeVisible();
  expect(await screen.findByText('Куратор группы — Анна Сергеевна')).toBeVisible();
  expect(screen.queryByRole('button', { name: /Нарисовать/ })).not.toBeInTheDocument();
  expect(screen.getByRole('button', { name: /Прикрепить/ })).toBeVisible();
});

it('у школьника по-прежнему рисунок, поделка и родители', async () => {
  works('SCHOOL');
  expect(await screen.findByText(/рисунок, доклад или фото поделки/)).toBeVisible();
  expect(screen.getByText(/Родители увидят работу/)).toBeVisible();
  expect(await screen.findByText('Классный руководитель — Анна Сергеевна')).toBeVisible();
  expect(screen.getByRole('button', { name: /Нарисовать/ })).toBeVisible();
});

it('номер согласован с родом: 2-й урок, 2-е занятие', () => {
  expect(nthLesson(TERMS.SCHOOL, 2)).toBe('2-й урок');
  expect(nthLesson(TERMS.COLLEGE, 2)).toBe('2-е занятие');
});

it('куратору колледжа пустые сообщения рассказывают о студентах, а не о родителях', async () => {
  const college = renderApp(<TermsProvider kind="COLLEGE"><MessageThreads /></TermsProvider>);
  expect(await screen.findByText(/^Студенты пишут из своего кабинета/)).toBeVisible();
  college.unmount();
  renderApp(<TermsProvider kind="SCHOOL"><MessageThreads /></TermsProvider>);
  expect(await screen.findByText(/^Родители пишут из своего кабинета/)).toBeVisible();
});

it('календарь колледжа зовёт добавить зачёты и не обещает показ родителям, если их входы выключены', async () => {
  const hint = /Добавьте зачёты, экзамены и практику: их увидят студенты/;
  const page = <TermsProvider kind="COLLEGE"><GroupCalendar /></TermsProvider>;
  const view = renderInGroup(page, groupData({ parentsEnabled: false }));
  expect(await screen.findByText(hint)).not.toHaveTextContent('родители');
  view.unmount();
  renderInGroup(page, groupData());
  expect(await screen.findByText(hint)).toHaveTextContent('студенты и родители');
});

it('отметка в колледже идёт по занятиям', async () => {
  const lesson = { lesson: 1, presentCount: 2, studentsTotal: 2, peopleOnPhoto: null };
  api.mockResolvedValue({ date: dateKey(), lesson: 1, lessons: [lesson], session: null } as never);
  renderInGroup(<TermsProvider kind="COLLEGE"><AttendanceFlow /></TermsProvider>, groupData());
  expect(await screen.findByRole('button', { name: /^1-е занятие/ })).toBeVisible();
  expect(screen.getByRole('button', { name: 'Ещё занятие' })).toBeVisible();
  expect(document.body).not.toHaveTextContent(/урок/i);
});

it('в шапке группы колледжа «Занятие», а удаления рядом с вкладками нет', async () => {
  api.mockResolvedValue(groupData() as never);
  renderApp(
    <TermsProvider kind="COLLEGE">
      <Routes><Route path="/g/:groupId" element={<GroupShell />}><Route index element={null} /></Route></Routes>
    </TermsProvider>,
    { route: '/g/g1' },
  );
  expect(await screen.findByRole('link', { name: 'Занятие' })).toHaveAttribute('aria-current', 'page');
  expect(await screen.findByRole('heading', { level: 1, name: '5 «А»' })).toBeVisible();
  expect(screen.queryByRole('button', { name: /Удалить/ })).not.toBeInTheDocument();
});
