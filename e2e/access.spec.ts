import AxeBuilder from '@axe-core/playwright';
import { type Page } from '@playwright/test';
import { answer, DETAIL, dialog, expect, firstMark, marks, open, panel, SPOT, test } from './support/app.ts';

/** The faults of a screen, short enough to read in the report. */
async function faults(page: Page, screen: string): Promise<string[]> {
  const { violations } = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'])
    .analyze();
  return violations.flatMap((v) => v.nodes.map((n) => `${screen}: ${v.id}: ${n.target.join(' ')}`));
}

for (const theme of ['light', 'dark', 'night'] as const) {
  test.describe(theme, () => {
    test.use({ saved: { theme } });

    test('screens without faults', async ({ page }) => {
      test.slow();
      const found: string[] = [];
      for (const address of ['/', DETAIL, '/zonas', '/zonas/semana', '/capturas', '/ajustes', '/acerca']) {
        await open(page, address);
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
        found.push(...(await faults(page, address)));
      }
      await open(page, DETAIL);
      await panel(page, SPOT.name).getByRole('button', { name: 'Ampliar el detalle' }).click();
      await expect(page.getByRole('button', { name: 'Reducir el detalle' })).toBeVisible();
      found.push(...(await faults(page, 'full detail')));
      expect(found).toEqual([]);
    });

    test('dialogs without faults', async ({ page }) => {
      test.slow();
      const found: string[] = [];
      for (const [button, name] of [
        ['Lubina', 'Qué pescas'],
        ['Capas del mapa', 'Capas del mapa'],
        ['Buscar un lugar de la costa', 'Buscar un lugar de la costa'],
        ['Más opciones', 'Marea'],
      ] as const) {
        await open(page);
        await page.getByRole('button', { name: button }).click();
        await expect(dialog(page, name)).toBeVisible();
        found.push(...(await faults(page, name)));
      }
      await open(page, '/capturas');
      await page.getByRole('button', { name: 'Anotar captura' }).click();
      await expect(dialog(page, 'Anotar captura')).toBeVisible();
      found.push(...(await faults(page, 'catch form')));
      expect(found).toEqual([]);
    });

    test.describe('in danger', () => {
      test.use({ scenario: 'storm' });
      test('screens without faults', async ({ page }) => {
        const found: string[] = [];
        for (const address of ['/', DETAIL, '/zonas']) {
          await open(page, address);
          found.push(...(await faults(page, address)));
        }
        expect(found).toEqual([]);
      });
    });
  });
}

test.describe('the first visit', () => {
  test.use({ saved: null });
  test('question and notice without faults', async ({ page }) => {
    await open(page);
    expect(await faults(page, 'first visit')).toEqual([]);
  });
});

test('all with the keyboard: skip to the hour, a spot, and back', async ({ page }) => {
  await open(page);
  await expect(marks(page).first()).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Ir a la hora' })).toBeFocused();
  const name = await firstMark(page);
  await marks(page).first().focus();
  await page.keyboard.press('Enter');
  await expect(panel(page, name)).toContainText('Condiciones del domingo 27');
  await page.getByRole('button', { name: 'Lubina', exact: true }).focus();
  await page.keyboard.press('Enter');
  await expect(dialog(page, 'Qué pescas')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page, 'Qué pescas')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Lubina', exact: true })).toBeFocused();
});

test('nothing wider than the screen, and buttons as large as a finger @layout', async ({ page }) => {
  for (const address of ['/', DETAIL, '/zonas', '/capturas', '/ajustes']) {
    await open(page, address);
    const wide = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(wide, address).toBeLessThanOrEqual(0);
    // WCAG 2.2 AA, 2.5.8.
    const small = await page.getByRole('button').evaluateAll((all) =>
      all
        .map((b) => ({ name: b.getAttribute('aria-label') ?? b.textContent, box: b.getBoundingClientRect() }))
        .filter(({ name, box }) => name && box.width > 0 && (box.width < 24 || box.height < 24))
        .map(({ name }) => name),
    );
    expect(small, address).toEqual([]);
  }
});

test('theme, tokens and fonts reach the page @layout', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await open(page);
  await expect(answer(page)).toBeAttached();
  const seen = await page.evaluate(async () => {
    await document.fonts.ready;
    return {
      theme: document.documentElement.dataset['theme'],
      space: getComputedStyle(document.documentElement).getPropertyValue('--s-4').trim(),
      fonts: [...document.fonts]
        .filter((f) => f.status === 'loaded')
        .map((f) => f.family.replaceAll('"', '')),
    };
  });
  expect(seen.theme).toBe('dark');
  expect(seen.space).toBe('16px');
  expect(seen.fonts).toEqual(expect.arrayContaining(['Sofia Sans', 'Sofia Sans Extra Condensed']));
});

test('the focus comes back when a screen or a place closes', async ({ page }) => {
  await open(page, '/');
  await expect(answer(page)).toBeVisible();
  const more = page.getByRole('button', { name: 'Más opciones' });
  for (const name of ['Ajustes', 'Mis capturas', 'Acerca de Marea']) {
    await more.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').getByRole('button', { name }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('heading', { level: 2, name })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(more).toBeFocused();
  }

  const mark = marks(page).nth(1);
  const at = [await mark.getAttribute('data-lat'), await mark.getAttribute('data-lon')];
  await mark.focus();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('button', { name: 'Cerrar' })).toBeVisible();
  await page.keyboard.press('Escape');
  // The mark, or the title of the home sheet if the map no longer shows it.
  await expect
    .poll(() =>
      page.evaluate(([lat, lon]) => {
        const el = document.activeElement;
        const isMark = el instanceof HTMLElement && el.dataset['lat'] === lat && el.dataset['lon'] === lon;
        return isMark || el?.matches('.ui-sheet-title h2') === true;
      }, at),
    )
    .toBe(true);
});
