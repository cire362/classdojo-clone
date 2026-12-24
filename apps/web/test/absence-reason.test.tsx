import { screen, within } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { attendanceTotals } from '@heroes/shared/attendance';
import type { Profile } from '../src/lib/api';
import { AttendanceHistory } from '../src/features/profile/components/AttendanceHistory';
import { AbsenceReason } from '../src/features/students/components/AbsenceReason';
import { renderApp } from './render';

vi.mock('../src/lib/api', async (orig) => ({ ...(await orig<typeof import('../src/lib/api')>()), api: vi.fn() }));
const { api } = await import('../src/lib/api');

const records: Profile['attendance']['records'] = [
  { date: '2026-12-10', lesson: 2, present: false, note: null },
  { date: '2026-12-10', lesson: 1, present: true, note: 'LATE' },
  { date: '2026-12-08', lesson: 1, present: false, note: null },
  { date: '2026-12-01', lesson: 1, present: false, note: 'EXCUSED' },
  { date: '2026-11-30', lesson: 1, present: true, note: null },
];

it('посещаемость в профиле: опоздания и пропуски по причинам', () => {
  renderApp(<AttendanceHistory attendance={{ ...attendanceTotals(records), records }} />);
  expect(screen.getByText(/Пропущено 3: без причины 2, по уважительной причине 1\. Опозданий: 1\./)).toBeInTheDocument();
  expect(screen.getByTitle('Опоздание')).toHaveTextContent(/опоздание/);
  expect(screen.getByTitle('Уважительная причина')).toBeInTheDocument();
  expect(screen.getAllByTitle('Пропуск без причины')).toHaveLength(2);
});

it('причина указывается сразу для всех пропусков за дни справки', async () => {
  vi.mocked(api).mockResolvedValue({ updated: 2 });
  const onSaved = vi.fn(async () => {});
  const { user } = renderApp(<AbsenceReason studentId="s1" records={records} onSaved={onSaved} />);
  await user.click(screen.getByRole('button', { name: 'Указать причину пропусков' }));
  const dialog = within(await screen.findByRole('dialog', { name: 'Причина пропусков' }));
  // Начинаем с последнего пропуска
  expect(dialog.getByLabelText('С')).toHaveValue('2026-12-10');
  expect(dialog.getByRole('status')).toHaveTextContent('Пропусков за эти дни: 1');
  await user.clear(dialog.getByLabelText('С'));
  await user.type(dialog.getByLabelText('С'), '2026-12-07');
  expect(dialog.getByRole('status')).toHaveTextContent('Пропусков за эти дни: 2');
  await user.click(dialog.getByRole('button', { name: 'Сохранить' }));
  expect(api).toHaveBeenCalledWith('PUT', '/teacher/students/s1/absences', { from: '2026-12-07', to: '2026-12-10', note: 'SICK' });
  expect(await screen.findByText('Причина указана в 2 пропусках')).toBeInTheDocument();
  expect(onSaved).toHaveBeenCalled();
});

it('без пропусков указывать нечего, а в дни без пропусков сохранить нельзя', async () => {
  const none = renderApp(<AbsenceReason studentId="s1" records={records.filter((r) => r.present)} onSaved={async () => {}} />);
  expect(screen.queryByRole('button')).not.toBeInTheDocument();
  none.unmount();
  const { user } = renderApp(<AbsenceReason studentId="s1" records={records} onSaved={async () => {}} />);
  await user.click(screen.getByRole('button', { name: 'Указать причину пропусков' }));
  const dialog = within(await screen.findByRole('dialog'));
  await user.clear(dialog.getByLabelText('По'));
  await user.clear(dialog.getByLabelText('С'));
  await user.type(dialog.getByLabelText('С'), '2026-12-02');
  await user.type(dialog.getByLabelText('По'), '2026-12-05');
  expect(dialog.getByText('За эти дни пропусков нет.')).toBeInTheDocument();
  expect(dialog.getByRole('button', { name: 'Сохранить' })).toBeDisabled();
});
