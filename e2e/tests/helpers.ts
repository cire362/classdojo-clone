import { expect, type APIRequestContext, type Page } from '@playwright/test';

export const TEACHER = {
  login: process.env.E2E_TEACHER_LOGIN ?? 'teacher',
  password: process.env.E2E_TEACHER_PASSWORD ?? 'teacher123',
};

export const IMAGES = new URL('../../services/detector/tests/images/', import.meta.url).pathname;

const H = { 'x-heroes-client': '1' };

export async function loginUi(page: Page, login: string, password: string) {
  await page.goto('/login');
  await page.fill('#login', login);
  await page.fill('#password', password);
  await page.getByRole('button', { name: 'Войти' }).click();
}

export async function loginApi(request: APIRequestContext, login = TEACHER.login, password = TEACHER.password) {
  const r = await request.post('/api/auth/login', { data: { login, password }, headers: H });
  expect(r.ok()).toBeTruthy();
}

/** Временная группа с учениками; удаляется в конце теста — данные стенда не засоряются */
export async function tempGroup(request: APIRequestContext, name: string, students: string[] = []) {
  await loginApi(request);
  const group = await (await request.post('/api/teacher/groups', { data: { name }, headers: H })).json();
  let credentials: { id: string; name: string; login: string; password: string }[] = [];
  if (students.length) {
    credentials = (await (await request.post(`/api/teacher/groups/${group.id}/students`, { data: { names: students }, headers: H })).json())
      .credentials;
  }
  return {
    id: group.id as string,
    credentials,
    remove: () => request.delete(`/api/teacher/groups/${group.id}`, { headers: H }),
  };
}

/** Предмет в каталоге учреждения, который в группе ведёт сам teacher; из каталога его убирает администратор */
export async function ownSubject(request: APIRequestContext, groupId: string, name: string) {
  await loginApi(request);
  const me = (await (await request.get('/api/auth/me')).json()).user.name;
  const teacher = (await (await request.get('/api/teacher/school-teachers')).json()).find((t: { name: string }) => t.name === me);
  const list = await (await request.post('/api/teacher/subjects', { headers: H, data: { name } })).json();
  const id: string = list.find((s: { name: string }) => s.name === name).id;
  const data = { subjectId: id, teacherId: teacher.id };
  const link = await request.post(`/api/teacher/groups/${groupId}/subjects`, { headers: H, data });
  expect(link.ok()).toBeTruthy();
  return {
    id,
    remove: async () => {
      await loginApi(request, process.env.E2E_ADMIN_LOGIN ?? 'admin', process.env.E2E_ADMIN_PASSWORD ?? 'admin12345');
      await request.delete(`/api/admin/subjects/${id}`, { headers: H });
      await loginApi(request);
    },
  };
}

export const uniq = (prefix: string) => `${prefix} ${Date.now().toString(36)}`;

/**
 * Ждёт конца анимаций появления перед проверкой доступности и скриншотом. Бесконечные анимации
 * (дыхание живого героя, таймеры) не ждём: они не заканчиваются
 */
export async function animationsDone(page: Page) {
  await page.evaluate(() =>
    Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getComputedTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => undefined)),
    ),
  );
}
