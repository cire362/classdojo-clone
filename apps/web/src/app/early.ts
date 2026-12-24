/**
 * Ранний старт загрузки данных — отдельный крошечный скрипт без зависимостей.
 * Он выполняется сразу после разбора HTML, пока браузер ещё качает React и код страниц,
 * и запрашивает данные открытой страницы. Приложение потом забирает готовые ответы
 * (api.ts → takeEarly). Пути здесь должны совпадать с теми, что запрашивают страницы.
 */
import { pagesFor, type PageKey } from './routes';

type EarlyMap = Map<string, { at: number; response: Promise<Response | null> }>;
const w = window as Window & { __heroesEarly?: EarlyMap };
const early: EarlyMap = (w.__heroesEarly ??= new Map());

function get(path: string) {
  if (early.has(path)) return;
  // Предел тот же, что в api.ts: зависший запрос не должен держать страницу вечно
  const init: RequestInit = { credentials: 'same-origin', signal: AbortSignal.timeout?.(30_000) };
  early.set(path, { at: Date.now(), response: fetch(`/api${path}`, init).catch(() => null) });
}

function key(d: Date) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function stored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

const role = () => stored('heroes:role');

const path = location.pathname;

// Код открытой страницы заказываем сразу (имена файлов сборки подставляет vite.config.ts)
const chunks = (window as Window & { __heroesChunks?: Partial<Record<PageKey, string[]>> }).__heroesChunks ?? {};
const preloaded = new Set<string>();
for (const key of pagesFor(path, role())) {
  for (const file of chunks[key] ?? []) {
    if (preloaded.has(file)) continue;
    preloaded.add(file);
    const link = document.createElement('link');
    link.rel = 'modulepreload';
    // Как у Vite: без crossorigin браузер скачал бы модуль второй раз
    link.crossOrigin = '';
    link.href = `/${file}`;
    document.head.appendChild(link);
  }
}

if (path !== '/login') {
  get('/auth/me');
  const group = /^\/g\/([^/]+)(?:\/([a-z]+))?\/?$/.exec(path);
  const student = /^\/s\/([^/]+)(?:\/hero)?$/.exec(path);
  const today = new Date();
  if (group) {
    const [, id, tab] = group;
    get(`/teacher/groups/${id}`);
    if (tab === 'stats') get(`/teacher/groups/${id}/stats?from=${key(new Date(today.getFullYear(), today.getMonth(), 1))}&to=${key(today)}`);
    if (tab === 'attendance') {
      // С главной отметка открывается сразу на занятии из расписания
      const lesson = /^[1-8]$/.exec(new URLSearchParams(location.search).get('lesson') ?? '');
      get(`/teacher/groups/${id}/attendance?date=${key(today)}${lesson ? `&lesson=${lesson[0]}` : ''}`);
    }
    if (tab === 'schedule') get(`/teacher/groups/${id}/schedule`);
  } else if (student) {
    get(`/teacher/students/${student[1]}/profile`);
  } else if (path === '/' || path === '/hero') {
    const forRole = (r: string | null) => {
      if (r === 'ADMIN' && path === '/') {
        // Раздел панели руководителя записан в адресе; без него открывается обзор за месяц
        const tab = new URLSearchParams(location.search).get('tab');
        get('/admin/school');
        if (!tab) get(`/admin/dashboard?by=group&from=${key(new Date(today.getFullYear(), today.getMonth(), 1))}&to=${key(today)}`);
        if (tab === 'teachers') get('/admin/teachers');
      }
      if (r === 'TEACHER' && path === '/') {
        get('/teacher/groups');
        get('/teacher/schedule');
      }
      if (r === 'STUDENT') {
        get('/student/profile');
        get('/student/news');
        if (path === '/hero') get('/hero-parts');
        else {
          get('/student/deadlines');
          get('/student/schedule');
        }
      }
      if (r === 'PARENT' && path === '/') {
        get('/parent/children');
        const child = stored('heroes:child');
        if (child) get(`/parent/children/${child}/profile`);
      }
    };
    const known = role();
    if (known) forRole(known);
    else {
      // Роль ещё не запомнена (первый вход на этом устройстве): узнаём её из уже идущего /auth/me
      early
        .get('/auth/me')
        ?.response.then((res) => res?.clone().json())
        .then((body: { user?: { role?: string } | null } | undefined) => forRole(body?.user?.role ?? null))
        .catch(() => undefined);
    }
  }
}
