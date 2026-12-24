import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { animationsDone, loginApi, loginUi, ownSubject, TEACHER, tempGroup, uniq } from './helpers';

const H = { 'x-heroes-client': '1' };
const DAYS = ['понедельник', 'вторник', 'среда', 'четверг', 'пятница', 'суббота', 'воскресенье'];
const DIRECTOR = { login: 'college', password: process.env.SEED_COLLEGE_PASSWORD ?? 'college12345' };

const axe = async (page: Page) => {
  await animationsDone(page);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);
};
const shot = (page: Page, name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage: true });

for (const colorScheme of ['light', 'dark'] as const) {
  test(`расписание: предмет и номер урока подставляются сами, неделю видят семьи (${colorScheme})`, async ({ page, browser, request }) => {
    test.setTimeout(90_000);
    const name = uniq('E2E расписание');
    const [first, second] = [uniq('E2E Алгебра'), uniq('E2E Геометрия')];
    const g = await tempGroup(request, name, ['Лиза Ершова', 'Марк Орлов']);
    const algebra = await ownSubject(request, g.id, first);
    const geometry = await ownSubject(request, g.id, second);
    const today = DAYS[(new Date().getDay() + 6) % 7]!;
    try {
      const parent = await (await request.post(`/api/teacher/students/${g.credentials[0]!.id}/parents`, { headers: H })).json();
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 375, height: 812 });
      await loginUi(page, TEACHER.login, TEACHER.password);
      await expect(page.getByRole('heading', { name: /Здравствуйте/ })).toBeVisible();

      // Преподаватель вносит два урока на сегодня, не закрывая окно
      await page.goto(`/g/${g.id}/schedule`);
      await expect(page.getByText('Расписания пока нет')).toBeVisible();
      await axe(page);
      await page.getByRole('button', { name: 'Урок', exact: true }).click();
      const dialog = page.getByRole('dialog', { name: 'Новый урок' });
      await dialog.getByLabel('День недели').selectOption({ label: today[0]!.toUpperCase() + today.slice(1) });
      await dialog.getByLabel('Предмет').selectOption(algebra.id);
      await dialog.getByLabel('Кабинет, если нужен').fill('305');
      await axe(page);
      await shot(page, `slot-${colorScheme}`);
      await dialog.getByRole('button', { name: 'Сохранить и добавить ещё' }).click();
      await expect(dialog.getByLabel('Предмет')).toHaveValue('');
      await dialog.getByLabel('Предмет').selectOption(geometry.id);
      await dialog.getByRole('button', { name: 'Сохранить', exact: true }).click();
      await expect(dialog).toHaveCount(0);
      await expect(page.getByRole('button', { name: `Изменить: ${today}, 2-й урок, ${second}` })).toBeVisible();
      await axe(page);
      await shot(page, `group-schedule-${colorScheme}`);

      // Главная: второй урок отмечается одним нажатием, предмет и номер уже стоят
      await page.goto('/');
      const mark = page.getByRole('link', { name: `Отметить: ${name}, ${second}` });
      await expect(mark).toBeVisible();
      await axe(page);
      await shot(page, `teacher-home-${colorScheme}`);
      await mark.click();
      await expect(page.getByRole('button', { name: /^2-й урок/ })).toHaveAttribute('aria-pressed', 'true');
      await axe(page);
      await shot(page, `attendance-${colorScheme}`);
      await page.getByRole('button', { name: 'Без фото' }).click();
      const picker = page.getByRole('combobox', { name: 'Предмет', exact: true });
      await expect(picker).toHaveValue(geometry.id);
      await page.getByRole('button', { name: 'Сохранить' }).click();
      await expect(page.getByRole('heading', { name: /Посещаемость.* сохранена/ })).toBeVisible();
      await page.goto('/');
      await expect(page.getByRole('link', { name: `Отметить: ${name}, ${first}` })).toBeVisible();
      await expect(mark).toHaveCount(0);
      await page.goto(`/g/${g.id}`);
      await expect(picker).toHaveValue(geometry.id);

      await page.goto('/schedule');
      await expect(page.getByRole('link', { name: new RegExp(second) }).first()).toBeVisible();
      await axe(page);

      const watch = async (login: string, password: string, open: (viewer: Page) => Promise<void>) => {
        const context = await browser.newContext({
          baseURL: test.info().project.use.baseURL, colorScheme, reducedMotion: 'reduce', viewport: { width: 375, height: 812 },
        });
        const viewer = await context.newPage();
        await loginUi(viewer, login, password);
        await open(viewer);
        await context.close();
      };
      await watch(g.credentials[0]!.login, g.credentials[0]!.password, async (student) => {
        await expect(student.getByRole('heading', { name: 'Уроки: сегодня' })).toBeVisible();
        await expect(student.getByRole('region', { name: 'Уроки: сегодня' })).toContainText(`${first}`);
        await axe(student);
        await shot(student, `student-home-${colorScheme}`);
        await student.getByRole('link', { name: 'Вся неделя' }).click();
        await expect(student.getByRole('heading', { name: 'Расписание', level: 1 })).toBeVisible();
        await expect(student.getByText(second)).toBeVisible();
        await axe(student);
        await shot(student, `student-week-${colorScheme}`);
      });
      await watch(parent.login, parent.password, async (viewer) => {
        await viewer.getByRole('button', { name: 'Расписание', exact: true }).click();
        await expect(viewer.getByText(first)).toBeVisible();
        await axe(viewer);
      });
    } finally {
      await algebra.remove();
      await geometry.remove();
      await g.remove();
    }
  });
}

test('звонки колледжа: директор добавляет занятие, время сохраняется', async ({ page, request }) => {
  await loginApi(request, DIRECTOR.login, DIRECTOR.password);
  const before = await (await request.get('/api/admin/bells')).json();
  try {
    await request.put('/api/admin/bells', {
      headers: H, data: { times: [{ start: '08:30', end: '10:00' }, { start: '10:10', end: '11:40' }], evenFirst: false },
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 375, height: 812 });
    await loginUi(page, DIRECTOR.login, DIRECTOR.password);
    await page.getByRole('button', { name: 'Звонки', exact: true }).click();
    await expect(page.getByLabel('2-е занятие: конец')).toHaveValue('11:40');
    await page.getByRole('button', { name: '3-е занятие', exact: true }).click();
    await page.getByLabel('3-е занятие: начало').fill('12:10');
    await page.getByLabel('3-е занятие: конец').fill('13:40');
    await axe(page);
    await shot(page, 'bells');
    await page.getByRole('button', { name: 'Сохранить', exact: true }).click();
    await expect(page.getByText('Звонки сохранены')).toBeVisible();
    await page.reload();
    await expect(page.getByLabel('3-е занятие: начало')).toHaveValue('12:10');
  } finally {
    await request.put('/api/admin/bells', { headers: H, data: before });
  }
});
