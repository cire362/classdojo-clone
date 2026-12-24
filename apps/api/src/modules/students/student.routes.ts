import { Hono } from 'hono';
import type { AppEnv } from '../../platform/auth.js';
import { changeOwnPassword } from '../accounts/index.js';
import { revokeLoginCards } from '../codes/index.js';

/** Вход студента. Роль проверяет сборка routes/student.ts */
export const studentAccountRoutes = new Hono<AppEnv>().post('/me/password', async (c) => {
  const user = c.get('user');
  // Карточка равна паролю: оставшись рабочей, она пускала бы того, от кого пароль и меняют
  await changeOwnPassword(user, await c.req.json().catch(() => null), (tx) => revokeLoginCards([user.studentId!], tx));
  return c.json({ ok: true });
});
