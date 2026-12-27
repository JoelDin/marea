import {
  answer,
  DETAIL,
  expect,
  marks,
  open,
  openFromMenu,
  panel,
  plate,
  SPOT,
  spotRows,
  test,
  textOf,
} from './support/app.ts';

const SAFE = /Mar dentro del límite|Quizá|Mejor (el|hoy)|Índice ≈?\d/;

test.describe('the weather provider is down', () => {
  test.use({ scenario: 'upstreamDown', brokenNetwork: true });
  test('says who fails, recommends nothing, and "Reintentar" recovers', async ({ page, world }) => {
    await open(page);
    await expect(plate(page).getByText('La fuente de datos no responde').last()).toBeInViewport();
    await expect(page.getByRole('main')).not.toContainText(SAFE);
    await expect(marks(page).filter({ hasText: /\d/ })).toHaveCount(0);
    world.scenario = 'calm';
    await page.getByRole('button', { name: 'Reintentar' }).first().click();
    await expect(answer(page)).toHaveText(/Mar dentro del límite: 0,\d\sm.*(Quizá|Mejor)/);
    await expect(marks(page).first()).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reintentar' })).toHaveCount(0);
    // The official warnings failed with the rest, and come back with the rest.
    await expect(answer(page)).not.toContainText('avisos oficiales sin comprobar');
  });
});

test.describe('an error page with a 200', () => {
  test.use({ scenario: 'html200', brokenNetwork: true });
  test('is discarded and said', async ({ page }) => {
    await open(page);
    await expect(plate(page).getByText('Han llegado datos defectuosos').last()).toBeInViewport();
    await expect(page.getByRole('main')).not.toContainText(SAFE);
    await expect(page.getByRole('button', { name: 'Reintentar' }).first()).toBeVisible();
  });
});

test.describe('a slow network', () => {
  test.use({ scenario: 'slow' });
  test('shows that it is loading, never a "safe" before the data', async ({ page }) => {
    await page.goto('/');
    await expect(answer(page)).toHaveText(/^Cargando la previsión/);
    await expect(page.getByRole('main')).not.toContainText(SAFE);
    await expect(answer(page)).not.toHaveText(/^Cargando/, { timeout: 30_000 });
    const smaller = page.getByRole('button', { name: 'Reducir el detalle' });
    if (await smaller.isVisible()) await smaller.click();
    // Three seconds an answer: the map asks for more after the plate has its own.
    await expect(marks(page).first()).toBeVisible({ timeout: 30_000 });
  });
});

test.describe('every value is null', () => {
  test.use({ scenario: 'allNull' });
  test('is unknown, neither safe nor dangerous', async ({ page }) => {
    await open(page);
    await expect(answer(page)).toHaveText(/^Seguridad sin comprobar: falta la altura de las olas\./);
    await expect(answer(page)).toContainText('No recomendamos ninguna zona.');
    await expect(answer(page)).not.toHaveText(/[Pp]eligro/);
    await expect(page.getByRole('main')).not.toContainText(SAFE);
    await expect(page.getByRole('main')).not.toContainText(/NaN|undefined|null/);

    await page.goto(DETAIL);
    const sheet = panel(page, SPOT.name);
    await expect(sheet).toContainText(/[Ss]in comprobar|Sin datos de mar/);
    await expect(sheet).not.toContainText(/Mantente lejos|de 100, condiciones/);
    await expect(sheet).not.toContainText(/NaN|undefined|null/);

    await sheet.getByRole('button', { name: 'Cerrar' }).click();
    await openFromMenu(page, 'Mejores zonas');
    await expect(spotRows(panel(page, 'Mejores zonas ahora'))).toHaveCount(0);
  });
});

test.describe('official warnings cannot be read', () => {
  test.use({ scenario: 'warningsDown', brokenNetwork: true });
  test('the forecast works and says they are unchecked, with the link', async ({ page }) => {
    await open(page);
    await expect(page.getByText(/avisos oficiales sin comprobar/i).first()).toBeInViewport();
    await expect(page.getByText('Avisos oficiales no disponibles').first()).toBeVisible();
    await expect(page.getByRole('link', { name: /AEMET/ }).first()).toHaveAttribute('href', /aemet\.es/);
  });
});

test.describe('an official warning in force', () => {
  test.use({ scenario: 'orangeWarning' });

  test('changes the first screen also when it arrives late', async ({ page }) => {
    await page.route('**/api/v1/warnings', async (route) => {
      await new Promise((done) => setTimeout(done, 7000));
      await route.fallback();
    });
    await open(page);
    // Until then the screen does not claim that somebody looked.
    await expect(plate(page)).toContainText('sin comprobar');
    await expect(answer(page)).toContainText(/no recomendamos|Peligro/, { timeout: 20_000 });
    await expect(plate(page)).not.toContainText('sin comprobar');
  });
  test('is seen first, in the plate, with its end', async ({ page }) => {
    await open(page);
    const warning = page.getByText(/: aviso oficial en vigor hasta el .*28\/12\/2026, 17:00/).first();
    await expect(warning).toBeInViewport({ ratio: 1 });
    // Part of the danger, right under the plate and over the map.
    const [danger, line] = [await plate(page).boundingBox(), await warning.boundingBox()];
    expect(line!.y - (danger!.y + danger!.height)).toBeLessThan(24);
    await expect(answer(page)).not.toHaveText(/^Mar dentro/);
  });
});

test.describe('the daily limit of data is reached', () => {
  test.use({ scenario: 'budget', brokenNetwork: true });
  test('says so and keeps the tides', async ({ page }) => {
    await open(page);
    await expect(plate(page).getByText('Límite diario de datos alcanzado').last()).toBeInViewport();
    await expect.poll(() => textOf(page.getByRole('main'))).toContain('Próxima bajamar: 12:45, 0,4 m');
  });
});

test.describe('a forecast of yesterday', () => {
  test.use({ scenario: 'staleDay' });
  test('shows its age', async ({ page }) => {
    await open(page);
    await expect(page.getByText(/^Previsión descargada hace 26\sh$/).first()).toBeVisible();
  });
});
