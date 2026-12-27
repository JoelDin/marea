import { expect, test } from '@playwright/test';

test('the app opens without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Marea' })).toBeVisible();
  expect(errors).toEqual([]);
});

test('the tokens, the theme and the committed fonts reach the page', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto('/');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  const loaded = await page.evaluate(async () => {
    await Promise.all(
      ['700 20px "Sofia Sans"', '850 20px "Sofia Sans Extra Condensed"'].map((f) => document.fonts.load(f)),
    );
    return [...document.fonts].map((f) => f.status);
  });
  expect(loaded).toEqual(['loaded', 'loaded']);
  expect(
    await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--s-4').trim()),
  ).toBe('16px');
});
