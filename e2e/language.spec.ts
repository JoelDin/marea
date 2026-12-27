import { type Page } from '@playwright/test';
import { DETAIL, expect, SPOT, test } from './support/app.ts';

const SCREENS = ['/', DETAIL, '/zonas', '/zonas/semana', '/capturas', '/ajustes', '/acerca'];
/** Words that only the language they belong to uses. */
const ONLY = {
  es: /\b(hoy|lunes|miércoles|jueves|viernes|ajustes|mejores|zonas sin conexión|bajando ahora|hace \d+ min|ninguna|puesto)\b/i,
  gl: /\b(hoxe|luns|mércores|xoves|venres|axustes|mellores|hai \d+ min|ningunha|posto)\b/i,
  en: /\b(today|monday|wednesday|thursday|friday|settings|best|ago|none|rank|tide)\b/i,
} as const;

/** Everything a person can see or a screen reader can say, except figures and names of places. */
const words = (page: Page): Promise<string> =>
  page.evaluate(() => {
    const said = [
      ...document.querySelectorAll('[aria-label],[title],[placeholder],[aria-valuetext],[alt]'),
    ].flatMap((e) =>
      ['aria-label', 'title', 'placeholder', 'aria-valuetext', 'alt'].map((a) => e.getAttribute(a) ?? ''),
    );
    // The names of the languages are always written in their own.
    const text = [...document.body.querySelectorAll('*')]
      .filter((e) => !e.closest('script,style,[lang]:not(html)'))
      .flatMap((e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent ?? ''));
    return [...said, ...text].join('\n').replace(/[  ]/g, ' ');
  });

for (const locale of ['es', 'gl', 'en'] as const) {
  test.describe(locale, () => {
    test.use({ saved: { locale } });
    for (const scenario of ['calm', 'storm'] as const) {
      test.describe(scenario, () => {
        test.use({ scenario });
        test('every screen is whole in its language, without raw keys', async ({ page }) => {
          for (const address of SCREENS) {
            await page.goto(address);
            await expect(page.locator('html')).toHaveAttribute('lang', locale);
            await expect(page.getByRole('slider').first()).toHaveAttribute('aria-valuetext', /\d[.,]\d\sm/);
            await expect(page.locator('.app-plate h2').filter({ hasText: /\d/ }).first()).toBeAttached();
            const text = await words(page);
            expect.soft(text, address).toMatch(ONLY[locale]);
            for (const other of ['es', 'gl', 'en'] as const)
              if (other !== locale) {
                const lines = text.split('\n').filter((line) => ONLY[other].test(line));
                expect.soft(lines, `${address}: texts in ${other}`).toEqual([]);
              }
            const raw = text.match(
              /\b[a-z][a-zA-Z]+(?:\.[a-z][a-zA-Z0-9]+){1,4}\b|\{\w+\}|undefined|NaN|\[object/g,
            );
            const keys = (raw ?? []).filter((k) => !/\.(es|gal|org|com|eu|int|gl|gob)\b/.test(k));
            expect.soft(keys, `${address}: raw keys`).toEqual([]);
          }
        });
      });
    }
  });
}

test('the language changes in settings, at once, and is kept', async ({ page }) => {
  await page.goto('/ajustes');
  await page.getByRole('radio', { name: 'Galego' }).check({ force: true });
  await expect(page.getByRole('region', { name: 'Axustes' })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Axustes' })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('lang', 'gl');
});

test.describe('dates in Galician', () => {
  test.use({ saved: { locale: 'gl' } });
  test('days and months have Galician names', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: /hoxe/ }).first()).toBeVisible();
    const days = await page
      .getByRole('group', { name: 'Días' })
      .getByRole('button')
      .evaluateAll((all) => all.map((d) => d.textContent.replace(/\s+/g, ' ')));
    const expected = ['hoxe', 'luns 28', 'martes 29', 'mércores 30', 'xoves 31', 'venres 1', 'sábado 2'];
    expect(days).toHaveLength(7);
    expected.slice(1).forEach((name, i) => expect(days[i + 1]).toContain(name));
    expect(days[0]).toContain('hoxe');
  });
});

for (const timezoneId of ['Asia/Tokyo', 'Pacific/Honolulu']) {
  test.describe(`a device set to ${timezoneId}`, () => {
    test.use({ timezoneId });
    test('hours and days are those of Galicia', async ({ page }) => {
      await page.goto('/');
      const hand = page.getByRole('slider', { name: 'Hora de la previsión' });
      await expect(hand).toHaveAttribute('aria-valuetext', /^hoy, 11:00\. Marea bajando, 1,1\sm\./);
      await expect(page.locator('.app-plate').getByRole('heading', { level: 2 })).not.toHaveText(/^Cargando/);
      await page.goto(DETAIL);
      const sheet = page.getByRole('region', { name: SPOT.name });
      await expect(sheet).toContainText('Condiciones del domingo 27, a las 11:00');
      await expect(sheet.getByRole('row', { name: /Bajamar 12:45/ })).toBeAttached();
      await page.goto('/capturas');
      await page.getByRole('button', { name: 'Anotar captura' }).click();
      await expect(page.getByLabel('Día y hora')).toHaveValue('2026-12-27T11:00');
    });
  });
}
