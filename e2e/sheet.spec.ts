import { type Page } from '@playwright/test';
import {
  at,
  choose,
  DETAIL,
  dialog,
  expect,
  hand,
  markNames,
  marks,
  minutes,
  open,
  OTHER_SPOT,
  panel,
  spoken,
  SPOT,
  test,
} from './support/app.ts';

/** Name of the first mark, once the map has settled on them. */
async function firstMark(page: Page): Promise<string> {
  await expect(marks(page).first()).toBeVisible();
  await page.waitForLoadState('networkidle');
  return /º, (.+), índice/.exec((await markNames(page))[0]!)![1]!;
}

test('tapping a spot opens its detail with every must-have @layout', async ({ page }) => {
  await open(page);
  const name = await firstMark(page);
  await marks(page).first().click();
  const sheet = panel(page, name);
  await expect(sheet.getByRole('heading', { name: name })).toBeInViewport();
  await expect(sheet).toContainText('Condiciones del domingo 27, a las 11:00');
  await expect(sheet).toContainText(/de 100, condiciones (flojas|normales|buenas|muy buenas)/);
  await expect(sheet).toContainText(/Confianza (baja|media|alta)/);
  // SPEC 5, detail panel: each of these blocks is a must-have.
  for (const name of [/^Índice de condiciones/, /^Marea (subiendo|bajando), /, 'Mar y tiempo', 'Sol y luna'])
    await expect(sheet.getByRole('heading', { name }).first()).toBeAttached();
  for (const name of ['De qué depende', 'Normas para lubina', 'De dónde sale cada dato'])
    await expect(sheet.getByRole('heading', { name })).toBeAttached();
  for (const text of [
    'Olas',
    'Mar de fondo',
    'Viento',
    'Corriente',
    'Temperatura del agua',
    'Presión',
    'Profundidad',
  ])
    await expect(sheet.getByRole('listitem').filter({ hasText: text }).first()).toBeAttached();
  await expect(sheet.getByRole('row', { name: /Bajamar 12:45 0,4\sm/ })).toBeAttached();
  await expect(sheet.getByText('Talla mínima: 42 cm')).toBeAttached();
});

test('tapping the sea opens that point', async ({ page }) => {
  await open(page, '/?s=lubina&m=boat');
  await expect(marks(page).first()).toBeVisible();
  await page.touchscreen.tap(200, 330);
  await expect(panel(page, 'Punto en el mar')).toContainText('Condiciones del domingo 27');
  await expect(page).toHaveURL(/p=43\.\d+,-7\.\d+/);
});

test('the sheet follows the hour, and its good hours move the hand', async ({ page }) => {
  await open(page, DETAIL);
  const sheet = panel(page, SPOT.name);
  await expect(sheet).toContainText('Condiciones del domingo 27, a las 11:00');
  await hand(page).focus();
  await page.keyboard.press('Shift+ArrowRight');
  await expect(sheet).toContainText('Condiciones del domingo 27, a las 12:00');
  const good = sheet.getByRole('button', { name: /^\d+–\d+\sh \S+ \d+/ }).first();
  const [, from, day] = /^(\d+)–\d+ h (\S+ \d+)/.exec((await good.innerText()).replace(/\s+/g, ' '))!;
  await good.click();
  const hour = `${from!.padStart(2, '0')}:00`;
  await expect.poll(() => spoken(page)).toContain(`${day}, ${hour}`);
  await expect(sheet).toContainText(`Condiciones del ${day}, a las ${hour}`);
});

test('the tide curve moves the hour by keyboard', async ({ page }) => {
  await open(page, DETAIL);
  const curve = page.getByRole('slider', { name: /^Altura de la marea/ });
  await curve.focus();
  await curve.press('ArrowRight');
  await expect.poll(() => minutes(page)).toBeGreaterThan(0);
});

test('grows, shrinks and closes, and Back returns to the map', async ({ page }) => {
  await open(page);
  const name = await firstMark(page);
  await marks(page).first().click();
  const sheet = panel(page, name);
  await sheet.getByRole('button', { name: 'Ampliar el detalle' }).click();
  await expect(sheet.getByRole('button', { name: 'Reducir el detalle' })).toBeVisible();
  await sheet.getByRole('button', { name: 'Reducir el detalle' }).click();
  await sheet.getByRole('button', { name: 'Cerrar' }).click();
  await expect(sheet.getByText(/^Condiciones del domingo 27/)).toHaveCount(0);
  await expect(page).not.toHaveURL(/p=/);
  await page.goBack();
  await expect(sheet.getByText(/^Condiciones del domingo 27/)).toBeVisible();
});

test('two spots are compared side by side', async ({ page }) => {
  await open(page, `/comparar?p=${at(SPOT)}&q=${at(OTHER_SPOT)}&s=lubina&m=shore`);
  await expect(page.getByRole('table').first()).toContainText(SPOT.name);
  await expect(page.getByRole('table').first()).toContainText(OTHER_SPOT.name);
});

test.describe('in danger', () => {
  test.use({ scenario: 'storm' });
  test('the detail says why and withdraws the index', async ({ page }) => {
    await open(page, DETAIL);
    const sheet = panel(page, SPOT.name);
    await expect(sheet.getByText('No recomendado', { exact: true }).last()).toBeInViewport();
    await expect(sheet).toContainText('Mantente lejos de la orilla.');
    await expect(sheet).toContainText('Índice retirado por el mar');
    await expect(sheet).not.toContainText(/de 100, condiciones|Mejores ratos/);
  });
});

test('layers: one colour and one movement at a time', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Capas del mapa' }).click();
  const layers = dialog(page, 'Capas del mapa');
  await choose(layers, 'Temperatura del agua');
  await choose(layers, 'Olas');
  await expect(layers.getByRole('radio', { name: 'Índice de condiciones' })).not.toBeChecked();
  await layers.getByRole('button', { name: 'Cerrar' }).click();
  await expect(page.getByRole('figure', { name: /Temperatura|Agua/ })).toBeVisible();
  await page.reload();
  await page.getByRole('button', { name: 'Capas del mapa' }).click();
  await expect(layers.getByRole('radio', { name: 'Temperatura del agua' })).toBeChecked();
  await expect(layers.getByRole('radio', { name: 'Olas' })).toBeChecked();
});
