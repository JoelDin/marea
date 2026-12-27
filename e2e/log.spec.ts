import { readFile } from 'node:fs/promises';
import { type Page } from '@playwright/test';
import { dialog, expect, open, panel, test } from './support/app.ts';
import { CAMERA, hasMetadata, photoWithPosition, storedPhotos } from './support/photo.ts';

const log = (page: Page) => panel(page, 'Mis capturas');
const PLACE = 'Laxe da Proba';

async function addCatch(page: Page, { photo = false, here = false } = {}): Promise<void> {
  await log(page).getByRole('button', { name: 'Anotar captura' }).click();
  const form = dialog(page, 'Anotar captura');
  if (photo) {
    await form.locator('input[type=file]').setInputFiles({
      name: 'IMG_0001.jpg',
      mimeType: 'image/jpeg',
      buffer: await photoWithPosition(page),
    });
    await expect(form.getByRole('img')).toBeVisible();
  }
  await form.getByLabel('Especie').selectOption('Sargo');
  await form.getByRole('textbox', { name: 'Longitud' }).fill('31');
  await form.getByRole('textbox', { name: 'Lugar' }).fill(PLACE);
  if (here) {
    await form.getByRole('button', { name: 'Mi posición' }).click();
    await expect(form.getByRole('region', { name: 'Condiciones guardadas' })).toContainText('Marea');
  }
  await form.getByText('Más datos').click();
  await form.getByRole('textbox', { name: 'Notas' }).fill('Con mar de fondo');
  await form.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(page.getByText('Captura guardada')).toBeVisible();
}
async function exported(page: Page): Promise<Buffer> {
  const [file] = await Promise.all([
    page.waitForEvent('download'),
    log(page).getByRole('button', { name: 'Exportar' }).click(),
  ]);
  expect(file.suggestedFilename()).toBe('marea-2026-12-27.json');
  return readFile(await file.path());
}

test('a catch with a photo is kept, edited, and its deletion can be undone', async ({ page }) => {
  await open(page, '/capturas');
  await expect(log(page)).toContainText('Tu diario está vacío');
  await addCatch(page, { photo: true });
  const entry = log(page).getByRole('button', { name: /^Sargo domingo/ });
  await expect(entry).toContainText('31 cm');
  await expect(entry).toContainText(PLACE);

  await page.reload();
  await entry.click();
  const form = dialog(page, 'Editar anotación');
  await expect(form.getByRole('img')).toBeVisible();
  await expect(form.getByLabel('Especie').locator('option:checked')).toHaveText('Sargo');
  await form.getByRole('textbox', { name: 'Longitud' }).fill('33');
  await form.getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(entry).toContainText('33 cm');

  await entry.click();
  await form.getByRole('button', { name: 'Borrar anotación' }).click();
  await expect(page.getByText('Anotación borrada')).toBeVisible();
  await expect(entry).toHaveCount(0);
  await page.getByRole('button', { name: 'Deshacer' }).click();
  await expect(entry).toContainText('33 cm');
  await page.reload();
  await expect(entry).toContainText('33 cm');
});

test('the stored photo has lost its position and camera', async ({ page }) => {
  await open(page, '/capturas');
  expect(hasMetadata(await photoWithPosition(page)), 'the test photo carries metadata').toBe(true);
  await addCatch(page, { photo: true });
  const photos = await storedPhotos(page);
  expect(photos).toHaveLength(1);
  expect(photos[0]!.length).toBeGreaterThan(500);
  expect(hasMetadata(photos[0]!)).toBe(false);

  const file = JSON.parse((await exported(page)).toString()) as { photos: { base64: string }[] };
  expect(file.photos).toHaveLength(1);
  expect(hasMetadata(Buffer.from(file.photos[0]!.base64, 'base64'))).toBe(false);
});

test('export, erase and import give back the same log', async ({ page }) => {
  await open(page, '/capturas');
  await addCatch(page, { photo: true });
  await log(page).getByRole('button', { name: 'Día sin captura' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Guardar', exact: true }).click();
  await expect(log(page).getByRole('listitem').filter({ hasText: 'Sin captura' })).toBeVisible();
  const first = await exported(page);

  await page.goto('/ajustes');
  await panel(page, 'Ajustes').getByRole('button', { name: 'Borrar todo' }).click();
  const sure = page.getByRole('alertdialog', { name: '¿Borrar todo tu diario?' });
  await sure.getByRole('button', { name: /^Borrar/ }).click();
  await expect(page.getByText('Diario borrado')).toBeVisible();
  expect(await storedPhotos(page)).toEqual([]);

  await page.goto('/capturas');
  await expect(log(page)).toContainText('Tu diario está vacío');
  const file = { name: 'marea-2026-12-27.json', mimeType: 'application/json', buffer: first };
  await log(page).locator('input[type=file]').setInputFiles(file);
  await expect(page.getByText(/Nuevas: 2\. Actualizadas: 0\. Ya las tenías: 0\./)).toBeVisible();
  await expect(log(page).getByRole('button', { name: /^Sargo domingo/ })).toContainText('31 cm');

  type File = { entries: { id: string }[]; photos: { id: string }[] };
  const data = (b: Buffer) => {
    const { entries, photos } = JSON.parse(b.toString()) as File;
    const byId = (a: { id: string }, c: { id: string }) => a.id.localeCompare(c.id);
    return { entries: entries.sort(byId), photos: photos.sort(byId) };
  };
  expect(data(await exported(page))).toEqual(data(first));

  await log(page).locator('input[type=file]').setInputFiles(file);
  await expect(page.getByText(/Nuevas: 0\. Actualizadas: 0\. Ya las tenías: 2\./)).toBeVisible();
});

test('a file that is not a log changes nothing', async ({ page }) => {
  await open(page, '/capturas');
  await addCatch(page);
  await log(page)
    .locator('input[type=file]')
    .setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') });
  await expect(page.getByText('Ese archivo no es un diario de Marea')).toBeVisible();
  await expect(log(page).getByRole('button', { name: /^Sargo domingo/ })).toBeVisible();
});

test.describe('privacy', () => {
  test.use({ permissions: ['geolocation'], geolocation: { latitude: 43.66123, longitude: -7.35678 } });

  test('no request carries a catch, a photo or the exact position', async ({ page, world }) => {
    await open(page);
    await page.getByRole('button', { name: 'Ir a mi posición' }).click();
    await expect(page.getByRole('img', { name: 'Tu posición' })).toBeVisible();
    await page.getByRole('button', { name: 'Buscar un lugar de la costa' }).click();
    await page.getByRole('combobox').fill('burela');
    await expect(page.getByRole('option').first()).toBeVisible();
    await expect.poll(() => world.asked.some((r) => r.url.includes('/geocode'))).toBe(true);
    await page.getByRole('combobox').press('Escape');

    await page.goto('/capturas');
    await addCatch(page, { photo: true, here: true });
    await expect(log(page).getByRole('button', { name: /^Sargo domingo/ })).toBeVisible();

    expect(world.asked.length).toBeGreaterThan(10);
    expect(world.asked.filter((r) => r.method !== 'GET' || r.body !== null)).toEqual([]);
    const sent = world.asked.map((r) =>
      decodeURIComponent(`${r.url} ${JSON.stringify(r.headers)}`).replaceAll('+', ' '),
    );
    // Two decimals are a square of a kilometre; three would be a stretch of shore.
    const secrets = [/43[.,]66\d/, /7[.,]35\d/, PLACE, 'Con mar de fondo', CAMERA, 'IMG_0001', 'sargo'];
    for (const secret of secrets)
      expect(sent.filter((s) => (typeof secret === 'string' ? s.includes(secret) : secret.test(s)))).toEqual(
        [],
      );
  });
});
