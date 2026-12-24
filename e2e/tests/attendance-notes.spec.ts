import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { animationsDone, loginUi, TEACHER, tempGroup, uniq } from './helpers';

const axe = async (page: Page) => {
  await animationsDone(page);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
};
const fits = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);

test('отметка с телефона: опоздание, болезнь и причина пропуска задним числом', async ({ page, request }) => {
  const group = await tempGroup(request, uniq('E2E Причины'), ['Анна Опоздавшая', 'Борис Болеющий', 'Вера Прогульщица']);
  try {
    await page.setViewportSize({ width: 375, height: 812 });
    await loginUi(page, TEACHER.login, TEACHER.password);
    await expect(page.getByRole('heading', { name: /Здравствуйте/ })).toBeVisible();
    await page.goto(`/g/${group.id}/attendance`);
    await page.getByRole('button', { name: 'Без фото' }).click();
    await page.getByLabel('Отметка: Анна Опоздавшая').selectOption('опоздал');
    await page.getByLabel('Отметка: Борис Болеющий').selectOption('болеет');
    await page.getByText('Вера Прогульщица', { exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Отмечено 1 из 3' })).toBeVisible();
    await axe(page);
    await fits(page);
    await page.getByRole('button', { name: 'Сохранить' }).click();
    await expect(page.getByText(/Присутствуют 1 из 3/)).toBeVisible();

    // Причина пропуска по справке — в карточке ученика
    const absent = group.credentials.find((c: { name: string }) => c.name === 'Вера Прогульщица')!;
    await page.goto(`/s/${absent.id}`);
    await page.getByRole('tab', { name: 'Посещаемость' }).click();
    await expect(page.getByText('Пропущено 1: без причины 1.')).toBeVisible();
    await page.getByRole('button', { name: 'Указать причину пропусков' }).click();
    const dialog = page.getByRole('dialog', { name: 'Причина пропусков' });
    await dialog.getByLabel('Причина').selectOption('Уважительная причина');
    await expect(dialog.getByText('Пропусков за эти дни: 1.')).toBeVisible();
    await axe(page);
    await fits(page);
    await dialog.getByRole('button', { name: 'Сохранить' }).click();
    await expect(page.getByText('Причина указана в 1 пропуске')).toBeVisible();
    await expect(page.getByText('Пропущено 1: по уважительной причине 1.')).toBeVisible();
    await axe(page);
  } finally {
    await group.remove();
  }
});
