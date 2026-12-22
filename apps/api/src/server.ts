import { serve } from '@hono/node-server';
import { createApp } from './app.js';
import { env } from './platform/env.js';
import { cleanupLoginAttempts, cleanupSessions } from './platform/auth.js';
import { prisma } from './platform/db.js';
import { expireArchivedFiles, purgeDeletedFiles } from './modules/files/index.js';
import { syncHeroParts } from './modules/hero/index.js';
import { purgeUnreachableMaterials } from './modules/materials/index.js';

const HOUR = 60 * 60 * 1000;
/** Docker ждёт остановки 10 секунд, потом убивает процесс: укладываемся раньше */
const SHUTDOWN_TIMEOUT = 8_000;

/** Уборка не нужна для ответа на запросы: ошибка в одном шаге не останавливает ни сервер, ни остальные шаги */
const CHORES = [
  cleanupLoginAttempts,
  cleanupSessions,
  // Срок хранения файлов архивных групп и файлы, которые не удалось стереть сразу
  () => expireArchivedFiles(),
  () => purgeDeletedFiles({ all: true }),
  purgeUnreachableMaterials,
];
let cleaning = false;
async function housekeeping() {
  if (cleaning) return;
  cleaning = true;
  for (const chore of CHORES) await chore().catch((err) => console.error('Уборка не удалась', err));
  cleaning = false;
}

await syncHeroParts();

const server = serve({ fetch: createApp().fetch, port: env.port }, (info) => {
  console.log(`API «Герои класса» слушает порт ${info.port} (TZ=${process.env.TZ ?? 'system'})`);
});
void housekeeping();
setInterval(() => void housekeeping(), HOUR).unref();

/** Обновление и перезапуск: начатые запросы завершаются, новые соединения не принимаются */
function shutdown() {
  setTimeout(() => process.exit(1), SHUTDOWN_TIMEOUT).unref();
  server.close(() => void prisma.$disconnect().finally(() => process.exit(0)));
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
