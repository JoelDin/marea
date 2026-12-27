import { type Page } from '@playwright/test';
import {
  answer,
  dock,
  expect,
  hand,
  marks,
  open,
  openFromMenu,
  panel,
  plate,
  setSignal,
  spotRows,
  test,
} from './support/app.ts';

test.use({ serviceWorkers: 'allow', brokenNetwork: true });

/** The app is stored and in charge of the page: from here on it opens with no signal. */
async function visit(page: Page, address = '/'): Promise<void> {
  await open(page, address);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.reload();
  await expect.poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null)).toBe(true);
  await expect(answer(page)).not.toHaveText(/^Cargando/);
  await page.waitForLoadState('networkidle');
}
/** Moves the clock the app remembers from the server, which is the one it uses without signal. */
const later = (page: Page, hours: number) =>
  page.evaluate((ms) => {
    const meta = JSON.parse(localStorage.getItem('marea.meta')!) as { now: number; fixedNow: number };
    localStorage.setItem(
      'marea.meta',
      JSON.stringify({ ...meta, now: meta.now + ms, fixedNow: meta.fixedNow + ms }),
    );
  }, hours * 3_600_000);

test('opens without signal, with the last forecast and its age', async ({ page, context, world }) => {
  await visit(page);
  const said = await answer(page).textContent();
  await later(page, 3);
  await setSignal(context, world, false);
  await page.reload();
  await expect(page.getByText(/Sin conexión · datos de hace 3\sh/).first()).toBeVisible();
  await expect(answer(page)).toHaveText(/Mar dentro del límite/);
  expect(said).toMatch(/Mar dentro del límite/);
  await expect(marks(page).first()).toBeVisible();
  await openFromMenu(page, 'Mejores zonas');
  await expect(spotRows(panel(page, 'Mejores zonas ahora')).first()).toBeVisible();

  await setSignal(context, world, true);
  await expect(page.getByText(/Sin conexión/)).toHaveCount(0);
});

test('an expired forecast recommends nothing, and the tides stay', async ({ page, context, world }) => {
  await visit(page);
  await later(page, 72);
  await setSignal(context, world, false);
  await page.reload();
  await expect(plate(page).getByText('Previsión caducada').last()).toBeInViewport();
  await expect(page.getByText(/Es de hace 3\sdías y ya no sirve para decidir/).first()).toBeVisible();
  await expect(page.getByRole('main')).not.toContainText(/Mar dentro del límite|Quizá|Índice ≈?\d/);
  await expect(marks(page).filter({ hasText: /\d/ })).toHaveCount(0);
  await expect(dock(page).getByText(/^Marea (subiendo|bajando), \d,\d\sm$/)).toBeVisible();
  await expect(hand(page)).toHaveAttribute('aria-valuetext', /Marea (subiendo|bajando)/);
});

test.describe('with an official warning read before', () => {
  test.use({ scenario: 'orangeWarning' });
  test('it stays without signal until its own end', async ({ page, context, world }) => {
    await visit(page);
    await later(page, 5);
    await setSignal(context, world, false);
    await page.reload();
    await expect(
      page.getByText(/: aviso oficial en vigor hasta el .*28\/12\/2026, 17:00/).first(),
    ).toBeVisible();
    await expect(answer(page)).not.toHaveText(/^Mar dentro/);
  });
});

test('an area is saved, listed, used without signal and deleted', async ({ page, context, world }) => {
  world.wholeMap = true;
  await visit(page, '/ajustes');
  const settings = panel(page, 'Ajustes');
  await settings.getByRole('radio', { name: '10 km' }).check({ force: true });
  await settings.getByRole('textbox', { name: 'Nombre' }).fill('Mi costa');
  await settings.getByRole('button', { name: 'Guardar zona' }).click();
  await expect(page.getByText(/^Zona guardada \(/)).toBeVisible({ timeout: 25_000 });
  await expect(settings.getByRole('button', { name: 'Borrar Mi costa' })).toBeVisible();

  await setSignal(context, world, false);
  await page.goto('/');
  await expect(answer(page)).toHaveText(/Mar dentro del límite/);
  await expect(marks(page).first()).toBeVisible();
  await expect(page.getByText('Mapa sencillo: el mapa de fondo no responde')).toHaveCount(0);

  await page.goto('/ajustes');
  await settings.getByRole('button', { name: 'Borrar Mi costa' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Borrar zona' }).click();
  await expect(settings.getByRole('button', { name: 'Borrar Mi costa' })).toHaveCount(0);
});

test('the search works without signal with the places of the app', async ({ page, context, world }) => {
  await visit(page);
  await setSignal(context, world, false);
  await page.reload();
  await page.getByRole('button', { name: 'Buscar un lugar de la costa' }).click();
  await page.getByRole('combobox').fill('burela');
  await expect(page.getByRole('option', { name: /^Burela/ })).toBeVisible();
  await expect(page.getByRole('dialog')).toContainText('Sin conexión: solo buscamos en Galicia.');
});
