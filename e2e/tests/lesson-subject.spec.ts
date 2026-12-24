import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { animationsDone, loginUi, ownSubject, TEACHER, tempGroup, uniq } from './helpers';

const axe = async (page: Page) => {
  await animationsDone(page);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);
};

for (const colorScheme of ['light', 'dark'] as const) {
  test(`единственный свой предмет выбран сам: баллы и отметка идут по нему (${colorScheme})`, async ({ page, request }) => {
    const subject = uniq('E2E Базы данных');
    const g = await tempGroup(request, uniq('E2E занятие'), ['Лиза Ершова', 'Марк Орлов']);
    const own = await ownSubject(request, g.id, subject);
    const picker = page.getByRole('combobox', { name: 'Предмет', exact: true });
    try {
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      await page.setViewportSize({ width: 375, height: 812 });
      await loginUi(page, TEACHER.login, TEACHER.password);
      await expect(page.getByRole('heading', { name: /Здравствуйте/ })).toBeVisible();
      await page.goto(`/g/${g.id}`);
      await expect(picker).toHaveValue(own.id);
      await page.getByRole('button', { name: /^Лиза Ершова/ }).click();
      await page.getByRole('button', { name: /Помог другу/ }).click();
      await expect(page.getByRole('button', { name: /^Лиза Ершова всего 1/ })).toBeVisible();

      await page.goto(`/g/${g.id}/attendance`);
      await page.getByRole('button', { name: 'Без фото' }).click();
      await expect(picker).toHaveValue(own.id);
      await axe(page);
      await page.screenshot({ path: test.info().outputPath(`attendance-subject-${colorScheme}.png`) });
      await page.getByRole('button', { name: 'Сохранить' }).click();
      await expect(page.getByRole('heading', { name: /Посещаемость сохранена/ })).toBeVisible();
      await page.getByRole('button', { name: 'Отметить заново' }).click();
      await expect(page.getByText(`уже отмечено (${subject})`)).toBeVisible();
      await axe(page);

      await page.goto(`/g/${g.id}/stats`);
      const summary = page.getByRole('region', { name: 'По предметам', exact: true });
      // Плюс за помощь и два посещения; без предмета не ушло ничего
      await expect(summary.getByRole('row', { name: new RegExp(subject) })).toContainText('+3');
      await expect(summary.getByRole('row', { name: /Без предмета/ })).toHaveCount(0);
    } finally {
      await own.remove();
      await g.remove();
    }
  });
}
