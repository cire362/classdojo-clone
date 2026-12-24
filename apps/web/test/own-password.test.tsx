import { beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Route, Routes, useNavigate } from 'react-router-dom';
import { AppLayout } from '../src/app/Layout';
import { AuthProvider } from '../src/features/auth';
import { ApiError, type Role } from '../src/lib/api';
import { SettingsPage } from '../src/pages/Settings';
import { renderApp } from './render';

vi.mock('../src/lib/api', async (orig) => ({ ...(await orig<typeof import('../src/lib/api')>()), api: vi.fn() }));
const api = vi.mocked((await import('../src/lib/api')).api);

const NEXT = 'новый-пароль-42';
let accepted: string;

function Back() {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>назад</button>;
}

/** Кабинет роли, открытый на настройках */
async function open(role: Role) {
  api.mockImplementation(async (method, path, body) => {
    if (path === '/auth/me') return { user: { login: 'masha.i', role, name: 'Маша Иванова', institution: 'COLLEGE' } } as never;
    if (method === 'POST' && path.endsWith('/me/password')) {
      if ((body as { currentPassword: string }).currentPassword !== accepted) throw new ApiError(400, 'Текущий пароль указан неверно');
      return { ok: true } as never;
    }
    return {} as never;
  });
  renderApp(
    <AuthProvider>
      <Routes>
        <Route element={<AppLayout />}>
          <Route path="*" element={<><SettingsPage /><Back /></>} />
        </Route>
      </Routes>
    </AuthProvider>,
  );
  await screen.findByRole('heading', { name: 'Настройки' });
  return userEvent.setup();
}

const changes = () => api.mock.calls.filter(([method, path]) => method === 'POST' && path.endsWith('/me/password'));
async function fill(user: ReturnType<typeof userEvent.setup>, current: string, next = NEXT, repeat = next) {
  for (const [label, value] of [['Текущий пароль', current], ['Новый пароль', next], ['Новый пароль ещё раз', repeat]]) {
    await user.clear(screen.getByLabelText(label));
    await user.type(screen.getByLabelText(label), value);
  }
}

beforeEach(() => {
  accepted = 'fox347moon';
});

describe('настройки студента и родителя', () => {
  it.each([['STUDENT', '/student/me/password'], ['PARENT', '/parent/me/password']] as const)(
    '%s меняет пароль по своему адресу; ошибка видна в форме и ввод не пропадает',
    async (role, path) => {
      const user = await open(role);
      expect(within(screen.getByRole('main')).getByText('masha.i')).toBeInTheDocument();
      await fill(user, 'не-тот');
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));
      expect(await screen.findByRole('alert')).toHaveTextContent('Текущий пароль указан неверно');
      expect(screen.getByLabelText('Новый пароль')).toHaveValue(NEXT);
      await fill(user, accepted);
      await user.click(screen.getByRole('button', { name: 'Сменить пароль' }));
      expect(await screen.findByText(/Пароль изменён/)).toBeInTheDocument();
      expect(screen.getByLabelText('Текущий пароль')).toHaveValue('');
      expect(changes().at(-1)).toEqual(['POST', path, { currentPassword: accepted, newPassword: NEXT }]);
    },
  );

  it('новая страница открывается с начала, «назад» место не трогает', async () => {
    const user = await open('STUDENT');
    const page = document.documentElement;
    page.scrollTop = 300;
    await user.click(screen.getByRole('link', { name: /Календарь/ }));
    expect(page.scrollTop).toBe(0);
    page.scrollTop = 200;
    await user.click(screen.getByRole('button', { name: 'назад' }));
    expect(page.scrollTop).toBe(200);
  });

  it('короткий пароль и опечатка во втором поле не отправляются', async () => {
    const user = await open('STUDENT');
    api.mockClear();
    await fill(user, accepted, 'корот');
    expect(screen.getByRole('button', { name: 'Сменить пароль' })).toBeDisabled();
    await fill(user, accepted, NEXT, `${NEXT}!`);
    expect(screen.getByText('Пароли не совпадают')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сменить пароль' })).toBeDisabled();
    expect(changes()).toEqual([]);
  });

  it('про QR-карточку предупреждён только студент; тихих часов и имени в этих настройках нет', async () => {
    await open('STUDENT');
    expect(screen.getByText(/QR-карточка для входа тоже перестанет работать/)).toBeInTheDocument();
    expect(screen.queryByLabelText('Как к вам обращаться')).not.toBeInTheDocument();
  });

  it('у родителя ссылка на настройки в шапке, а про карточку входа ничего нет', async () => {
    await open('PARENT');
    expect(within(screen.getByRole('banner')).getByRole('link', { name: /Настройки/ })).toHaveAttribute('href', '/settings');
    expect(screen.queryByText(/QR-карточка/)).not.toBeInTheDocument();
  });
});
