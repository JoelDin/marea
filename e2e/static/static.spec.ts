import { join, resolve } from 'node:path';
import { type BrowserContext, type Page, expect, test as base } from '@playwright/test';
import { type Collected, collectCopies } from '../../apps/edge/src/collect.ts';
import { OPEN_HOSTS } from '../../apps/edge/src/hosts.ts';
import { INDEX_NAME } from '../../apps/edge/src/published.ts';
import { MockProviders, SAMPLE_NOW } from '../../apps/server/src/upstream/mock.ts';
import { HOUR } from '@marea/shared';

const ROOT = resolve(import.meta.dirname, '../..');
const NAME = { warnings: 'warnings_galicia.json' };

interface World {
  readonly errors: string[];
  readonly hosts: Set<string>;
  copies: Collected | null;
  offline: boolean;
}
/** The internet of these tests: the samples of the mock server, answered as the real services would. */
const test = base.extend<{ world: World }, { samples: { providers: MockProviders; copies: Collected } }>({
  samples: [
    // eslint-disable-next-line no-empty-pattern
    async ({}, use) => {
      const providers = new MockProviders(join(ROOT, 'fixtures'), 'calm', () => SAMPLE_NOW);
      const copies = await collectCopies({
        cacheDir: null,
        dataDir: join(ROOT, 'data'),
        fetch: providers.fetch,
        now: () => SAMPLE_NOW,
        log: () => undefined,
      });
      await use({ providers, copies });
    },
    { scope: 'worker' },
  ],
  world: [
    async ({ context, samples, baseURL }, use) => {
      const world: World = { errors: [], hosts: new Set(), copies: samples.copies, offline: false };
      const origin = new URL(baseURL!).origin;
      await context.clock.install({ time: SAMPLE_NOW });
      await context.route(/^https?:/, async (route) => {
        const url = new URL(route.request().url());
        if (world.offline) return route.abort('internetdisconnected');
        if (url.origin === origin) {
          const live = /^\/marea\/live\/(.+)$/.exec(url.pathname)?.[1];
          if (live === undefined) return route.continue();
          if (live === INDEX_NAME && world.copies) return route.fulfill({ json: world.copies.index });
          const body = world.copies?.files.get(live);
          return body
            ? route.fulfill({ contentType: 'application/json', body: Buffer.from(body) })
            : route.fulfill({ status: 404 });
        }
        world.hosts.add(url.host);
        if (!OPEN_HOSTS.includes(url.host)) {
          const open = { 'access-control-allow-origin': '*' };
          // The base map is not what is tested here: an index of a map with no tiles in it.
          return url.pathname === '/planet'
            ? route.fulfill({
                headers: open,
                json: { tilejson: '3.0.0', tiles: [`${url.origin}/{z}/{x}/{y}.pbf`] },
              })
            : route.fulfill({ status: 204, headers: open });
        }
        const r = await samples.providers.fetch(url.href, {});
        return route.fulfill({
          status: r.status,
          headers: {
            'content-type': r.headers.get('content-type') ?? '',
            'access-control-allow-origin': '*',
          },
          body: Buffer.from(await r.arrayBuffer()),
        });
      });
      context.on('console', (m) => {
        if (m.type() === 'error') world.errors.push(`${m.text()} ${m.location().url}`);
      });
      context.on('weberror', (e) => world.errors.push(e.error().message));
      await returning(context);
      await use(world);
    },
    { auto: true },
  ],
});
const returning = (context: BrowserContext) =>
  context.addInitScript(() => {
    if (location.protocol.startsWith('http') && localStorage.getItem('marea.settings') === null)
      localStorage.setItem(
        'marea.settings',
        JSON.stringify({
          version: 1,
          species: 'lubina',
          speciesChosen: true,
          mode: 'shore',
          noticeAccepted: 1,
        }),
      );
  });
const plate = (page: Page) => page.getByRole('region', { name: 'Respuesta' });
const answered = (page: Page) =>
  expect(plate(page).getByText(/^Mar dentro del límite: 0,4\sm$/)).toBeVisible();

test('answers with the sources asked from the browser and the published copies', async ({ page, world }) => {
  await page.goto('./');
  await answered(page);
  await expect(
    page.getByRole('region', { name: 'Hora y marea' }).getByText(/^Marea bajando, 1,1\sm$/),
  ).toBeVisible();
  await expect(plate(page).getByText(/avisos oficiales/)).toHaveCount(0);
  expect([...world.hosts]).toContain('marine-api.open-meteo.com');
  for (const closed of ['www.aemet.es', 'servizos.meteogalicia.gal', 'coastwatch.noaa.gov'])
    expect([...world.hosts]).not.toContain(closed);
  expect(world.errors).toEqual([]);
});

test('says that the warnings are not checked when the copy is old', async ({ page, world, samples }) => {
  const { index, files } = samples.copies;
  const id = 'warnings/galicia';
  world.copies = {
    files,
    index: {
      ...index,
      copies: {
        ...index.copies,
        [id]: { file: NAME.warnings, fetchedAt: (SAMPLE_NOW - 3 * HOUR) as typeof SAMPLE_NOW },
      },
    },
  };
  await page.goto('./');
  await expect(
    plate(page)
      .getByText(/avisos oficiales/)
      .first(),
  ).toBeVisible();
  expect(world.errors).toEqual([]);
});

test('every screen keeps its address inside the folder of the site', async ({ page, world }) => {
  for (const path of ['zonas', 'zonas/semana', 'capturas', 'ajustes', 'acerca']) {
    await page.goto(path);
    await expect(page.getByRole('heading').first()).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/marea/${path}$`));
  }
  await expect(page.getByText(/Esta versión no tiene servidor propio/)).toBeVisible();
  expect(world.errors).toEqual([]);
});

test('works without signal after the first visit', async ({ page, world }) => {
  await page.goto('./');
  await answered(page);
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload();
  await answered(page);
  await page.waitForLoadState('networkidle');
  world.offline = true;
  await page.context().setOffline(true);
  await page.reload();
  await expect(plate(page)).toBeVisible();
  await answered(page);
});
