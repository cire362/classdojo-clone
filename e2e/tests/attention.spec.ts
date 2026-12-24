import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { animationsDone, loginUi, TEACHER, tempGroup, uniq } from './helpers';

const check = async (page: Page) => {
  await animationsDone(page);
  const result = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'best-practice']).analyze();
  expect(result.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(376);
};

test('прогульщик виден куратору на главной и в статистике, после справки исчезает из списка', async ({ page, request }) => {
  const group = await tempGroup(request, uniq('E2E Внимание'), ['Вера Частопропускающая', 'Глеб Прилежный']);
  const [absent, present] = group.credentials;
  const headers = { 'x-heroes-client': '1' };
  try {
    for (const lesson of [1, 2, 3]) {
      const res = await request.post(`/api/teacher/groups/${group.id}/attendance`, {
        headers, data: { lesson, presentStudentIds: [present!.id], notes: {}, peopleOnPhoto: null, subtractedTeacher: false },
      });
      expect(res.ok()).toBeTruthy();
    }
    await page.setViewportSize({ width: 375, height: 812 });
    await loginUi(page, TEACHER.login, TEACHER.password);
    await expect(page.getByRole('heading', { name: /Требуют внимания/ })).toBeVisible();
    const more = page.getByRole('button', { name: /Показать ещё/ });
    if (await more.isVisible()) await more.click();
    await check(page);
    await page.getByRole('link', { name: /Вера Частопропускающая/ }).click();
    await page.getByRole('tab', { name: 'Посещаемость' }).click();
    await page.getByRole('button', { name: 'Указать причину пропусков' }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Сохранить' }).click();
    await expect(page.getByText('Пропущено 3: по болезни 3.')).toBeVisible();

    await page.goto(`/g/${group.id}/stats`);
    await expect(page.getByText(/Сейчас таких нет/)).toBeVisible();
    expect((await request.get(`/api/teacher/students/${absent!.id}/profile`)).ok()).toBeTruthy();
    await check(page);
  } finally {
    await group.remove();
  }
});
