import { act, fireEvent, screen } from '@testing-library/react';
import { Route, Routes } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { AppLayout } from '../src/app/Layout';
import { AuthProvider } from '../src/features/auth';
import { ApiError } from '../src/lib/api';
import { renderApp } from './render';

vi.mock('../src/lib/api', async (orig) => ({ ...(await orig<typeof import('../src/lib/api')>()), api: vi.fn() }));
const api = vi.mocked((await import('../src/lib/api')).api);

it('без связи выход не притворяется удачным: сеанс на общем компьютере остался бы открытым', async () => {
  let online = false;
  api.mockImplementation(async (_method, path) => {
    if (path === '/auth/me') return { user: { login: 't', role: 'TEACHER', name: 'Анна Петровна' } } as never;
    if (path === '/auth/logout' && !online) throw new ApiError(0, 'Нет связи с сервером. Проверьте интернет');
    return {} as never;
  });
  renderApp(
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<p>Экран входа</p>} />
        <Route path="*" element={<AppLayout />} />
      </Routes>
    </AuthProvider>,
  );
  await screen.findByText('Анна Петровна');
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Выйти' })));
  expect(screen.getByText(/Выйти не получилось\. Нет связи/)).toBeInTheDocument();
  expect(screen.queryByText('Экран входа')).not.toBeInTheDocument();
  online = true;
  await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Выйти' })));
  expect(await screen.findByText('Экран входа')).toBeInTheDocument();
});
