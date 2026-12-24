import { screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import type { AttentionStudent } from '../src/lib/api';
import { AttentionList } from '../src/features/attention';
import { renderApp } from './render';

vi.mock('../src/lib/api', async (orig) => ({ ...(await orig<typeof import('../src/lib/api')>()), api: vi.fn() }));
const { api } = await import('../src/lib/api');

const student = (i: number, patch: Partial<AttentionStudent> = {}): AttentionStudent => ({
  id: `s${i}`, name: `Студент ${i}`, group: { id: 'g1', name: 'ИС-21' }, lessons: 12, missed: 5, unexcused: 4, overdue: [], ...patch,
});
const answer = (students: AttentionStudent[]) => vi.mocked(api).mockResolvedValue({ from: '2026-11-25', to: '2026-12-24', students });

beforeEach(() => vi.mocked(api).mockReset());

it('на главной: имя с группой, причины и ссылка на карточку; длинный список раскрывается', async () => {
  const overdue = ['Реферат', 'Практическая 1', 'Практическая 2'].map((title, i) => ({
    id: `a${i}`, title, subject: i ? null : 'История', dueOn: '2026-12-01',
  }));
  answer([student(1, { overdue }), student(2, { unexcused: 0, overdue: overdue.slice(0, 2) }), ...[3, 4, 5, 6, 7].map((i) => student(i))]);
  const { user } = renderApp(<AttentionList />);
  expect(await screen.findByRole('heading', { name: 'Требуют внимания (7)' })).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('GET', '/teacher/attention');
  const first = screen.getByRole('link', { name: /Студент 1/ });
  expect(first).toHaveAttribute('href', '/s/s1');
  expect(first).toHaveTextContent('Студент 1, ИС-21');
  expect(first).toHaveTextContent('Без причины пропущено 4 из 12 уроков');
  expect(first).toHaveTextContent('Не сдано в срок: 3, «Реферат» (История), «Практическая 1» и ещё 1');
  expect(screen.getByRole('link', { name: /Студент 2/ })).not.toHaveTextContent('Без причины');
  expect(screen.queryByRole('link', { name: /Студент 6/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Показать ещё 2' }));
  expect(screen.getByRole('link', { name: /Студент 7/ })).toBeInTheDocument();
});

it('в группе пустой список говорит, что таких нет, а на главной блока нет', async () => {
  answer([]);
  const group = renderApp(<AttentionList groupId="g1" />);
  expect(await screen.findByText(/Сейчас таких нет/)).toBeInTheDocument();
  expect(api).toHaveBeenCalledWith('GET', '/teacher/groups/g1/attention');
  group.unmount();
  const home = renderApp(<AttentionList />);
  await vi.waitFor(() => expect(api).toHaveBeenCalledWith('GET', '/teacher/attention'));
  expect(home.container).toHaveTextContent('');
});
