import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { animationsDone, loginUi, ownSubject, TEACHER, tempGroup, uniq } from './helpers';

const axe = async (page: Page) => {
  await animationsDone(page);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
};
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);
const tomorrow = () => {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
/** Завтра может начаться новый месяц: тогда срок на следующей странице календаря */
const openMonthOfTomorrow = async (page: Page) => {
  if (tomorrow().slice(8) === '01') await page.getByRole('button', { name: 'Следующий месяц' }).click();
};

for (const colorScheme of ['light', 'dark'] as const) {
  test(`срок задания: дисциплина, главная ученика, календарь (${colorScheme})`, async ({ page, browser, request, baseURL }) => {
    const subject = uniq('E2E Базы данных');
    const g = await tempGroup(request, uniq('E2E сроки'), ['Лиза Ершова']);
    const own = await ownSubject(request, g.id, subject);
    try {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 375, height: 812 });
      await loginUi(page, TEACHER.login, TEACHER.password);
      await expect(page.getByRole('heading', { name: /Здравствуйте/ })).toBeVisible();
      await page.goto(`/g/${g.id}/assignments`);
      await page.getByRole('button', { name: 'Новое задание' }).click();
      // Единственная своя дисциплина в группе уже выбрана
      await expect(page.getByLabel('Предмет')).toHaveValue(own.id);
      await page.getByLabel('Что сделать').fill('Спроектировать таблицы');
      await page.getByLabel('Сдать до').fill(tomorrow());
      await axe(page);
      await fits(page);
      await page.getByRole('button', { name: 'Выдать задание' }).click();
      await expect(page.getByRole('link', { name: /Спроектировать таблицы/ })).toContainText(subject);

      const context = await browser.newContext({ baseURL, colorScheme, reducedMotion: 'reduce', viewport: { width: 375, height: 812 } });
      const pupil = await context.newPage();
      await loginUi(pupil, g.credentials[0].login, g.credentials[0].password);
      const due = pupil.getByRole('region', { name: 'Нужно сдать' }).getByRole('link', { name: /Спроектировать таблицы/ });
      await expect(due).toContainText('Завтра');
      await expect(due).toContainText(subject);
      await axe(pupil);
      await fits(pupil);
      await pupil.screenshot({ path: test.info().outputPath(`deadlines-home-${colorScheme}.png`) });

      await pupil.getByRole('link', { name: 'Календарь', exact: true }).click();
      await openMonthOfTomorrow(pupil);
      await expect(pupil.getByRole('link', { name: /Спроектировать таблицы/ })).toContainText('Не сдано');
      await axe(pupil);
      await fits(pupil);
      await pupil.getByRole('link', { name: /Спроектировать таблицы/ }).click();
      const task = pupil.getByRole('listitem').filter({ has: pupil.getByRole('heading', { name: 'Спроектировать таблицы' }) });
      await expect(task).toBeFocused();
      await task.getByLabel('Текст ответа, если нужен').fill('Схема готова');
      await task.getByRole('button', { name: 'Сдать ответ' }).click();
      await expect(task.getByText('На проверке').first()).toBeVisible();
      await pupil.goto('/');
      await expect(pupil.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(pupil.getByRole('region', { name: 'Нужно сдать' })).toHaveCount(0);
      await context.close();

      await page.goto(`/g/${g.id}/calendar`);
      await openMonthOfTomorrow(page);
      const inCalendar = page.getByRole('link', { name: /Спроектировать таблицы/ });
      await expect(inCalendar).toContainText('Сдали 1 из 1');
      await axe(page);
      await fits(page);
      await inCalendar.click();
      await expect(page.getByText('Схема готова')).toBeVisible();
    } finally {
      await own.remove();
      await g.remove();
    }
  });
}
