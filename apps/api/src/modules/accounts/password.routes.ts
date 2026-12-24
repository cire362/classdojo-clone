import { Hono } from 'hono';
import type { AppEnv } from '../../platform/auth.js';
import { changeOwnPassword } from './service.js';

/** Смена своего пароля: подключается в кабинет роли. У студента свой маршрут в модуле students: у него есть ещё QR-карточка */
export const ownPasswordRoutes = new Hono<AppEnv>().post('/me/password', async (c) => {
  await changeOwnPassword(c.get('user'), await c.req.json().catch(() => null));
  return c.json({ ok: true });
});
