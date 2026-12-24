import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { animationsDone, loginUi, tempGroup, uniq } from './helpers';

const H = { 'x-heroes-client': '1' };
const NEXT = 'moy-novyy-parol';
const axe = async (page: Page) => {
  await animationsDone(page);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);
};
const change = async (page: Page, current: string, next = NEXT) => {
  await page.getByLabel('Текущий пароль').fill(current);
  await page.getByLabel('Новый пароль', { exact: true }).fill(next);
  await page.getByLabel('Новый пароль ещё раз').fill(next);
  await page.getByRole('button', { name: 'Сменить пароль' }).click();
};

for (const colorScheme of ['light', 'dark'] as const) {
  test(`ученик и родитель сами меняют пароль с телефона (${colorScheme})`, async ({ browser, request }) => {
    const g = await tempGroup(request, uniq('E2E пароль'), ['Лиза Ершова']);
    const open = async () => (await browser.newContext({
      baseURL: test.info().project.use.baseURL, colorScheme, reducedMotion: 'reduce', viewport: { width: 375, height: 812 },
    })).newPage();
    try {
      const pupil = g.credentials[0];
      const parent = await (await request.post(`/api/teacher/students/${pupil.id}/parents`, { headers: H })).json();

      const phone = await open();
      const tablet = await open();
      for (const page of [phone, tablet]) {
        await loginUi(page, pupil.login, pupil.password);
        await expect(page.getByRole('link', { name: 'Собрать героя' })).toBeVisible();
      }
      await phone.getByRole('link', { name: 'Настройки' }).click();
      await expect(phone.getByRole('heading', { name: 'Настройки' })).toBeVisible();
      // Кнопка в профиле ниже первого экрана, а страница открывается с начала
      expect(await phone.evaluate(() => scrollY)).toBe(0);
      await expect(phone.getByText(pupil.login, { exact: true })).toBeVisible();
      await axe(phone);
      await phone.screenshot({ path: test.info().outputPath(`settings-student-${colorScheme}.png`), fullPage: true });
      await change(phone, 'ne-tot-parol');
      await expect(phone.getByRole('alert')).toHaveText('Текущий пароль указан неверно');
      await axe(phone);
      await change(phone, pupil.password);
      await expect(phone.getByText('Пароль изменён. На других устройствах выполнен выход')).toBeVisible();
      await phone.goto('/');
      await expect(phone.getByRole('link', { name: 'Собрать героя' })).toBeVisible();

      // На другом устройстве нужен новый пароль
      await tablet.goto('/');
      await expect(tablet).toHaveURL(/\/login$/);
      await loginUi(tablet, pupil.login, pupil.password);
      await expect(tablet.getByRole('alert')).toContainText('Неверный логин или пароль');
      await loginUi(tablet, pupil.login, NEXT);
      await expect(tablet.getByRole('link', { name: 'Собрать героя' })).toBeVisible();

      const family = await open();
      await loginUi(family, parent.login, parent.password);
      await family.getByRole('link', { name: 'Настройки' }).click();
      await expect(family.getByText(parent.login, { exact: true })).toBeVisible();
      await expect(family.getByText(/QR-карточка/)).toHaveCount(0);
      await axe(family);
      await family.screenshot({ path: test.info().outputPath(`settings-parent-${colorScheme}.png`), fullPage: true });
      await change(family, parent.password);
      await expect(family.getByText('Пароль изменён. На других устройствах выполнен выход')).toBeVisible();
      await family.getByRole('button', { name: 'Выйти' }).click();
      await expect(family).toHaveURL(/\/login$/);
      await loginUi(family, parent.login, NEXT);
      await expect(family.getByRole('navigation', { name: 'Разделы' })).toBeVisible();
      for (const page of [phone, tablet, family]) await page.context().close();
    } finally {
      await g.remove();
    }
  });
}
