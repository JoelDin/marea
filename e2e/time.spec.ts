import { type Page } from '@playwright/test';
import {
  answer,
  days,
  dock,
  expect,
  hand,
  markNames,
  marksSettled,
  marks,
  minutes,
  open,
  spoken,
  test,
} from './support/app.ts';

const HOUR = 60;
/** The three things that must move together: what the hand says, the tide written and the marks. */
const screen = async (page: Page) => ({
  hand: await spoken(page),
  tide: await dock(page)
    .getByText(/^Marea (subiendo|bajando)/)
    .textContent(),
  marks: (await markNames(page)).join(),
});

test.describe('the hand of the hours', () => {
  test.beforeEach(async ({ page }) => {
    await open(page);
    await expect(marks(page).first()).toBeVisible();
    await expect.poll(() => spoken(page)).toMatch(/^hoy, 11:00\. Marea bajando, 1,1 m\. Índice/);
  });

  test('by keyboard: ten minutes, an hour, a day, the end and now', async ({ page }) => {
    await hand(page).focus();
    for (const [key, at] of [
      ['ArrowRight', 10],
      // The step of an hour stops at whole hours.
      ['Shift+ArrowRight', HOUR],
      ['ArrowLeft', 50],
      ['PageUp', 24 * HOUR + 50],
      ['PageDown', 50],
      ['Home', 0],
    ] as const) {
      await page.keyboard.press(key);
      await expect.poll(() => minutes(page), key).toBe(at);
    }
    await page.keyboard.press('End');
    const end = Number(await hand(page).getAttribute('aria-valuemax'));
    await expect.poll(() => minutes(page)).toBe(end);
    await page.keyboard.press('ArrowRight');
    expect(await minutes(page)).toBe(end);
  });

  test('map, tide and values follow the hour, and the answer stays', async ({ page }) => {
    const said = await answer(page).textContent();
    await marksSettled(page);
    const before = await screen(page);
    await hand(page).focus();
    // Low water at 12:45, so at 15:00 the tide is rising.
    for (let i = 0; i < 4; i++) await page.keyboard.press('Shift+ArrowRight');
    await expect.poll(() => spoken(page)).toMatch(/^hoy, 15:00\. Marea subiendo, \d,\d m\. Índice/);
    await expect(dock(page).getByText(/^Marea subiendo/)).toBeVisible();
    await expect.poll(async () => (await screen(page)).marks).not.toBe(before.marks);
    const after = await screen(page);
    const height = (text: string) => /\d,\d m/.exec(text.replace(/\s/g, ' '))?.[0];
    expect(height(after.tide ?? '')).toBe(height(after.hand));
    await expect(answer(page)).toHaveText(said!);

    await page.getByRole('button', { name: 'Ahora', exact: true }).click();
    await expect.poll(() => minutes(page)).toBe(0);
    await expect.poll(() => screen(page)).toEqual(before);
  });

  test('by finger: a drag moves twenty pixels an hour, and a tap goes to that hour', async ({ page }) => {
    const box = (await hand(page).boundingBox())!;
    const y = box.y + box.height / 2;
    const touch = await page.context().newCDPSession(page);
    const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number) =>
      touch.send('Input.dispatchTouchEvent', { type, touchPoints: x === undefined ? [] : [{ x, y }] });
    await send('touchStart', 300);
    for (let x = 290; x >= 200; x -= 10) await send('touchMove', x);
    // Finger down: the hour already follows it, before letting go.
    await expect.poll(() => minutes(page)).toBeGreaterThan(4 * HOUR);
    expect(await minutes(page)).toBeLessThanOrEqual(5 * HOUR);
    await send('touchEnd');
    await expect(dock(page).getByText(/^Marea subiendo/)).toBeVisible();

    await page.getByRole('button', { name: 'Ahora', exact: true }).click();
    await expect.poll(() => minutes(page)).toBe(0);
    await page.touchscreen.tap(box.x + box.width - 30, y);
    await expect.poll(() => minutes(page)).toBeGreaterThan(2 * HOUR);
  });

  test('by mouse: dragging moves the hour @layout', async ({ page }) => {
    const box = (await hand(page).boundingBox())!;
    const y = box.y + box.height / 2;
    const x = box.x + box.width / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x - 40, y, { steps: 5 });
    await page.mouse.move(x - 120, y, { steps: 10 });
    await page.mouse.move(x - 100, y, { steps: 3 });
    const during = await spoken(page);
    await page.mouse.up();
    await expect.poll(() => minutes(page)).toBeGreaterThanOrEqual(0);
    // On a phone the tape moves under a fixed hand; on a wide screen the hand goes to the pointer.
    await expect.poll(() => minutes(page)).toBeGreaterThan(HOUR);
    expect(during).not.toMatch(/^hoy, 11:00/);
  });

  test('seven days, each one a tap away @layout', async ({ page }) => {
    await expect(days(page)).toHaveCount(7);
    const names = ['hoy', 'lunes 28', 'martes 29', 'miércoles 30', 'jueves 31', 'viernes 1', 'sábado 2'];
    for (const [i, name] of names.entries()) {
      const day = days(page).nth(i);
      await day.click();
      await expect(day).toHaveAttribute('aria-pressed', 'true');
      await expect.poll(() => spoken(page)).toMatch(new RegExp(`^${name}, .+Marea .+Índice`));
    }
  });
});

test('seven days of forecast from now can be reached', async ({ page }) => {
  await open(page);
  expect(Number(await hand(page).getAttribute('aria-valuemax'))).toBeGreaterThanOrEqual(6 * 24 * HOUR);
});

test('the last hour of the seven days has its own values', async ({ page }) => {
  await open(page);
  await hand(page).press('End');
  await expect
    .poll(() => spoken(page))
    .toMatch(/^domingo 3, 10:00\. Marea (subiendo|bajando), \d,\d m\. Índice/);
});
