import { type Locator } from '@playwright/test';
import {
  choose,
  DETAIL,
  answer,
  dialog,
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

const shown = async (list: Locator) => (await spotRows(list).allTextContents()).join();

test.describe('filters', () => {
  test('changing species changes the answer everywhere', async ({ page }) => {
    await open(page);
    await expect(marks(page).first()).toBeVisible();
    const before = await textOf(plate(page));
    await page.getByRole('button', { name: 'Lubina', exact: true }).click();
    await choose(dialog(page, 'Qué pescas'), 'Calamar');
    await dialog(page, 'Qué pescas').getByRole('button', { name: 'Cerrar' }).click();
    await expect(page.getByRole('button', { name: 'Calamar', exact: true })).toBeVisible();
    await expect.poll(() => textOf(plate(page))).not.toBe(before);
    await openFromMenu(page, 'Mejores zonas');
    await expect(page.getByRole('button', { name: /^Calamar · costa · 30\skm/ })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Calamar', exact: true })).toBeVisible();
  });

  test('from land or by boat is chosen on the map, in one tap', async ({ page }) => {
    await open(page);
    const before = await textOf(plate(page));
    const where = page.getByRole('group', { name: 'Desde dónde pescas' });
    await expect(where.getByRole('radio', { name: 'Desde tierra' })).toBeChecked();
    await where.getByRole('radio', { name: 'En barco' }).click();
    await expect(where.getByRole('radio', { name: 'En barco' })).toBeChecked();
    await expect.poll(() => textOf(plate(page))).not.toBe(before);
    await page.reload();
    await expect(where.getByRole('radio', { name: 'En barco' })).toBeChecked();
  });

  test('shore or boat changes the limits and is kept in the address', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Lubina', exact: true }).click();
    const species = dialog(page, 'Qué pescas');
    await expect(species).toContainText('Cambia los límites de seguridad.');
    await choose(species, 'Barco');
    await species.getByRole('button', { name: 'Cerrar' }).click();
    await expect(page.getByRole('radio', { name: 'En barco' }).first()).toBeChecked();
    await marks(page).first().press('Enter');
    await expect(page).toHaveURL(/m=boat/);
  });

  test('a shorter distance leaves only nearer spots', async ({ page }) => {
    await open(page);
    await openFromMenu(page, 'Mejores zonas');
    const list = panel(page, 'Mejores zonas ahora');
    await expect(list.getByRole('heading', { name: /zonas equivalentes/ }).first()).toBeVisible();
    const before = await shown(list);
    await list.getByRole('button', { name: /^Lubina · costa/ }).click();
    await dialog(page, 'Qué pescas').getByRole('button', { name: '5 km', exact: true }).click();
    await dialog(page, 'Qué pescas').getByRole('button', { name: 'Cerrar' }).click();
    await expect(list.getByRole('button', { name: /^Lubina · costa · 5\skm/ })).toBeVisible();
    await expect.poll(() => shown(list)).not.toBe(before);
    await expect(spotRows(list).first()).toBeVisible();
    const far = (await spotRows(list).allTextContents())
      .map((row) => /(\d+(?:,\d)?)\skm/.exec(row)?.[1] ?? '99')
      .filter((km) => Number(km.replace(',', '.')) > 5);
    expect(far).toEqual([]);
  });

  test('a method can be chosen, shows on the button and is kept', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Lubina', exact: true }).click();
    const species = dialog(page, 'Qué pescas');
    const method = species.getByRole('button', { name: 'Spinning' });
    await method.click();
    await expect(method).toHaveAttribute('aria-pressed', 'true');
    await species.getByRole('button', { name: 'Cerrar' }).click();
    await expect(page.getByRole('button', { name: 'Lubina · 1', exact: true })).toBeVisible();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Lubina · 1', exact: true })).toBeVisible();
  });

  test('equal spots are said to be equal, not put in a false order', async ({ page }) => {
    await open(page);
    await openFromMenu(page, 'Mejores zonas');
    const list = panel(page, 'Mejores zonas ahora');
    const title = list.getByRole('heading', { name: /^\d+ zonas equivalentes: elige por cercanía$/ }).first();
    await expect(title).toBeVisible();
    const said = Number(/^\d+/.exec(await textOf(title))![0]);
    const tied = spotRows(list).filter({ hasText: 'Puesto 1' });
    expect(await tied.count()).toBeLessThan(said);
    await list
      .getByRole('button', { name: /^Ver \d+ más/ })
      .first()
      .click();
    await expect(tied.nth(4)).toBeVisible();
    // A long list stops at the nearest, and says so.
    const listed = await tied.count();
    if (listed < said) await expect(list.getByText(new RegExp(`${listed} más cercanas`))).toBeVisible();
    else expect(listed).toBe(said);
  });
});

test.describe('search', () => {
  test('finds a cape of the coast by name and goes there', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Buscar un lugar de la costa' }).click();
    const box = page.getByRole('combobox', { name: 'Buscar un lugar de la costa' });
    await box.fill('cabo burela');
    await expect(page.getByRole('option', { name: /^Cabo Burela/ }).first()).toBeVisible();
    await box.press('ArrowDown');
    await box.press('Enter');
    await expect(dialog(page, 'Buscar un lugar de la costa')).toHaveCount(0);
    await expect(marks(page).filter({ visible: true }).first()).toBeVisible();
  });

  test('says when nothing has that name', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Buscar un lugar de la costa' }).click();
    await page.getByRole('combobox').fill('zzzzqqqq');
    await expect(dialog(page, /Buscar/)).toContainText('Nada con ese nombre');
  });

  test.describe('with the search service down', () => {
    test.use({ brokenNetwork: true });
    test('still finds the places that come with the app, and says so', async ({ page, world }) => {
      world.only = { '/geocode': 'upstreamDown' };
      await open(page);
      await page.getByRole('button', { name: 'Buscar un lugar de la costa' }).click();
      await page.getByRole('combobox').fill('burela');
      await expect(page.getByRole('option', { name: /^Burela/ })).toBeVisible();
      await expect(dialog(page, /Buscar/)).toContainText('La búsqueda en internet no responde ahora.');
    });
  });
});

test.describe('my position', () => {
  test.describe('allowed', () => {
    test.use({ permissions: ['geolocation'], geolocation: { latitude: 43.66123, longitude: -7.35678 } });
    test('goes to it and marks it', async ({ page }) => {
      await open(page);
      await page.getByRole('button', { name: 'Ir a mi posición' }).click();
      await expect(page.getByRole('img', { name: 'Tu posición' })).toBeInViewport();
    });
  });
  test('denied: explains it and leaves the search', async ({ page }) => {
    await open(page);
    await page.getByRole('button', { name: 'Ir a mi posición' }).click();
    await expect(page.getByText('Sin permiso de ubicación')).toBeVisible();
    await expect(page.getByText('Actívalo en los ajustes del navegador o busca un lugar.')).toBeVisible();
  });
  test.describe('without a fix', () => {
    test.use({ permissions: ['geolocation'] });
    test('says it was not found', async ({ page, context }) => {
      await context.setGeolocation(null);
      await open(page);
      await page.getByRole('button', { name: 'Ir a mi posición' }).click();
      await expect(page.getByText('No encontramos tu posición')).toBeVisible();
    });
  });
});

test('favourites: save, find again after a reload, delete and undo', async ({ page }) => {
  await open(page, DETAIL);
  const actions = page.getByRole('group', { name: 'Acciones de esta zona' });
  await actions.getByRole('button', { name: 'Guardar' }).click();
  await expect(actions.getByRole('button', { name: 'Guardada' })).toBeVisible();
  await panel(page, SPOT.name).getByRole('button', { name: 'Cerrar' }).click();
  await page.reload();

  await openFromMenu(page, 'Favoritos');
  const favourites = dialog(page, 'Favoritos');
  await favourites.getByRole('button', { name: `Opciones de ${SPOT.name}` }).click();
  await dialog(page, SPOT.name).getByRole('button', { name: 'Borrar' }).click();
  await expect(page.getByText(`Borrado: ${SPOT.name}`)).toBeVisible();
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(favourites.getByRole('button', { name: `Opciones de ${SPOT.name}` })).toBeVisible();
  await favourites.getByRole('button', { name: new RegExp(`^${SPOT.name}`) }).click();
  await expect(panel(page, SPOT.name)).toBeVisible();
});

test('without favourites it says how to add one', async ({ page }) => {
  await open(page);
  await openFromMenu(page, 'Favoritos');
  await expect(dialog(page, 'Favoritos')).toContainText('Aún no hay favoritos');
});

test('the place of a link does not become the place one starts from', async ({ page }) => {
  const mine = async () =>
    (
      JSON.parse((await page.evaluate(() => localStorage.getItem('marea.settings'))) ?? '{}') as {
        lastPoint?: { lat: number };
      }
    ).lastPoint?.lat;
  await open(page);
  const before = await mine();
  await page.goto('/?p=42.2484,-8.7859&s=pulpo&m=boat');
  await expect(marks(page).first()).toBeVisible();
  // The map saves where it was left a moment after it stops.
  await page.waitForTimeout(1500);
  expect(await mine()).toBe(before);
});

test('Back closes the search and stays on the same screen, and a place chosen in it is one step', async ({
  page,
}) => {
  await open(page);
  const address = page.url();
  const search = dialog(page, 'Buscar un lugar de la costa');
  const button = page.getByRole('button', { name: 'Buscar un lugar de la costa' });
  await button.click();
  await expect(search).toBeVisible();
  await page.goBack();
  await expect(search).toHaveCount(0);
  expect(page.url()).toBe(address);

  await button.click();
  await page.getByRole('combobox').fill('Finisterre');
  await page.getByRole('option').first().click();
  await expect(panel(page, 'Fisterra')).toBeVisible();
  await page.goBack();
  await expect(panel(page, 'Fisterra')).toHaveCount(0);
  await expect(search).toHaveCount(0);
  await expect(answer(page)).toBeAttached();
});
