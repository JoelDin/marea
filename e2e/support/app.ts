import { readFileSync } from 'node:fs';
import { type BrowserContext, type Locator, type Page, test as base, expect } from '@playwright/test';

/** Cases of the mock server, `apps/server/src/upstream/mock.ts`. */
export type Scenario =
  | 'normal'
  | 'calm'
  | 'storm'
  | 'upstreamDown'
  | 'html200'
  | 'allNull'
  | 'slow'
  | 'warningsDown'
  | 'orangeWarning'
  | 'budget'
  | 'staleDay';

export interface SavedSettings {
  readonly species?: string;
  readonly speciesChosen?: boolean;
  readonly mode?: 'shore' | 'boat';
  readonly locale?: 'es' | 'gl' | 'en';
  readonly theme?: 'light' | 'dark' | 'night';
  readonly methods?: readonly string[];
  readonly maxDistanceKm?: number | null;
  readonly noticeAccepted?: number;
}
export interface Asked {
  readonly method: string;
  readonly url: string;
  readonly body: string | null;
  readonly headers: Readonly<Record<string, string>>;
}
export interface World {
  /** Case sent with each request. A test may change it half way: the provider breaks, or comes back. */
  scenario: Scenario;
  /** Another case for the addresses that contain a text. */
  only: Readonly<Record<string, Scenario>>;
  /** No signal, for the page and for its service worker. */
  offline: boolean;
  /** The mock server has two squares of base map. This answers any other with one of those two. */
  wholeMap: boolean;
  /** Everything the page and its workers asked of our server. */
  readonly asked: Asked[];
}
export interface AppOptions {
  scenario: Scenario;
  /** What a returning visitor has saved; null for the first visit. */
  saved: SavedSettings | null;
  /**
   * The test breaks the network on purpose. The browser itself then writes "Failed to load resource" to the
   * console, which no page can avoid. Any other error still fails the test.
   */
  brokenNetwork: boolean;
}

const RETURNING: SavedSettings = {
  species: 'lubina',
  speciesChosen: true,
  mode: 'shore',
  noticeAccepted: 1,
};
const isWeb = (url: URL) => url.protocol === 'http:' || url.protocol === 'https:';

export const test = base.extend<AppOptions & { world: World }>({
  scenario: ['calm', { option: true }],
  saved: [{}, { option: true }],
  brokenNetwork: [false, { option: true }],
  world: [
    async ({ context, baseURL, scenario, saved, brokenNetwork }, use) => {
      const origin = new URL(baseURL!).origin;
      const world: World = { scenario, only: {}, offline: false, wholeMap: false, asked: [] };
      const strangers: string[] = [];
      const errors: string[] = [];

      await context.route(
        (url) => isWeb(url) && url.origin !== origin,
        async (route) => {
          strangers.push(route.request().url());
          await route.abort();
        },
      );
      // Only to our own server, and not as a header of the context: that would start cross-origin checks.
      await context.route(
        (url) => url.origin === origin,
        async (route) => {
          const url = route.request().url();
          if (world.offline) return route.abort('internetdisconnected');
          if (world.wholeMap && /\/basemap\/\d+\//.test(url)) {
            const response = await route.fetch({ url: `${origin}/basemap/14/7851/5975.pbf` });
            return route.fulfill({ response });
          }
          const special = Object.entries(world.only).find(([text]) => url.includes(text));
          return route.continue({
            headers: { ...route.request().headers(), 'x-marea-scenario': special?.[1] ?? world.scenario },
          });
        },
      );
      context.on('request', (r) => {
        if (new URL(r.url()).origin !== origin) return;
        world.asked.push({ method: r.method(), url: r.url(), body: r.postData(), headers: r.headers() });
      });
      context.on('console', (m) => {
        if (m.type() !== 'error') return;
        if (brokenNetwork && m.text().startsWith('Failed to load resource')) return;
        errors.push(m.text());
      });
      context.on('weberror', (e) => errors.push(e.error().message));

      if (saved) await remember(context, { ...RETURNING, ...saved });
      await use(world);
      expect(errors, 'errors in the console').toEqual([]);
      expect(strangers, 'requests to other sites').toEqual([]);
    },
    { auto: true },
  ],
});
export { expect };

/** Settings of an earlier visit. What the test changes later is kept when the page loads again. */
async function remember(context: BrowserContext, settings: SavedSettings): Promise<void> {
  await context.addInitScript(
    (value) => {
      // The blank page a tab starts with has no storage.
      if (location.protocol.startsWith('http') && localStorage.getItem('marea.settings') === null)
        localStorage.setItem('marea.settings', value);
    },
    JSON.stringify({ version: 1, ...settings }),
  );
}

// ---- Parts of the screen, by what they say ----

export const plate = (page: Page): Locator => page.getByRole('region', { name: 'Respuesta' });
/** The whole answer in one sentence, as a screen reader says it. */
export const answer = (page: Page): Locator => plate(page).getByRole('heading', { level: 2 });
/** Buttons over the map. */
export const controls = (page: Page): Locator => page.getByRole('group', { name: 'Controles del mapa' });
export const hand = (page: Page): Locator => page.getByRole('slider', { name: 'Hora de la previsión' });
export const dock = (page: Page): Locator => page.getByRole('region', { name: 'Hora y marea' });
export const days = (page: Page): Locator => page.getByRole('group', { name: 'Días' }).getByRole('button');
export const marks = (page: Page): Locator =>
  page.getByRole('group', { name: 'Zonas de pesca en el mapa' }).getByRole('button');
/** What each mark says, read in one go: the map replaces them while it moves. */
export const markNames = (page: Page): Promise<string[]> =>
  marks(page).evaluateAll((all) => all.map((m) => m.querySelector('.ui-hidden')?.textContent ?? ''));
/** Name of the first mark, once its index is in. The proposed spot may have no rank at the present hour. */
export async function firstMark(page: Page): Promise<string> {
  const read = async () => /(?:^|º, |\. )([^,.]+), índice/.exec((await markNames(page))[0] ?? '')?.[1];
  await expect.poll(read).toBeTruthy();
  return (await read())!;
}
/** Waits until the map has worked out every mark and stops changing them, to compare with it later. */
export async function marksSettled(page: Page): Promise<void> {
  let last = '';
  await expect
    .poll(
      async () => {
        const now = (await markNames(page)).join();
        const still = now === last && now.includes('índice') && !now.includes('sin comprobar');
        last = now;
        return still;
      },
      { intervals: [500] },
    )
    .toBe(true);
}
/** Panel over the map, with the heading it has now. */
export const panel = (page: Page, name: string | RegExp): Locator => page.getByRole('region', { name });
export const dialog = (page: Page, name: string | RegExp): Locator => page.getByRole('dialog', { name });
/** Rows of a list of spots: the only ones that carry an index. */
export const spotRows = (within: Locator): Locator =>
  within.getByRole('listitem').getByRole('button', { name: /Índice ≈?\d+/ });

/** Opens the app and waits for the first answer. */
export async function open(page: Page, address = '/'): Promise<void> {
  await page.goto(address);
  await expect(answer(page)).not.toHaveText(/^Cargando/);
}
export async function openFromMenu(page: Page, entry: string): Promise<void> {
  await page.getByRole('button', { name: 'Más opciones' }).click();
  await dialog(page, 'Marea').getByRole('button', { name: entry, exact: true }).click();
}
/** Options drawn as a row of words: the radio itself is hidden under its label. */
export const choose = (within: Page | Locator, option: string): Promise<void> =>
  within.getByRole('radio', { name: option }).check({ force: true });

/** Text of an element with the thin and fixed spaces of figures as plain ones. */
export const textOf = async (l: Locator): Promise<string> =>
  ((await l.textContent()) ?? '').replace(/\s+/g, ' ').trim();
/** Hour on the hand, as minutes from the first one offered. */
export const minutes = async (page: Page): Promise<number> =>
  Number(await hand(page).getAttribute('aria-valuenow'));
export const spoken = async (page: Page): Promise<string> =>
  ((await hand(page).getAttribute('aria-valuetext')) ?? '').replace(/\s+/g, ' ');

/** Whole on screen, with nothing on top. */
export async function expectSeen(l: Locator): Promise<void> {
  await expect(l).toBeInViewport({ ratio: 0.99 });
  const free = await l.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    const home = el.closest('section, header');
    return top !== null && home !== null && home.contains(top);
  });
  expect(free, 'nothing covers it').toBe(true);
}

/** Cuts the signal, or brings it back. */
export async function setSignal(context: BrowserContext, world: World, on: boolean): Promise<void> {
  world.offline = !on;
  await context.setOffline(!on);
}

/** What the plate proposes, as said: the forecast decides it, so tests read it instead of fixing it. */
export async function proposal(page: Page) {
  const said = await textOf(answer(page));
  const m =
    /(Quizá|Mejor) (hoy|el (\S+ \d+)), de (\d+) a (\d+) h, en (.+?)\. (Confianza (?:baja|media|alta))/.exec(
      said,
    );
  if (!m) throw new Error(`The plate proposes nothing: ${said}`);
  return { sure: m[1]!, day: m[3] ?? 'hoy', from: m[4]!, to: m[5]!, spot: m[6]!, confidence: m[7]! };
}

interface Spot {
  readonly name: string;
  readonly lat: number;
  readonly lon: number;
}
/** The spots from the shore nearest to where the map opens: the catalogue may change, so no name is written here. */
const shore = (() => {
  const file = new URL('../../data/v1/spots.json', import.meta.url);
  const { spots } = JSON.parse(readFileSync(file, 'utf8')) as {
    spots: { mode: string; lat: number; lon: number; label: { kind: string; name: string } }[];
  };
  const far = ({ lat, lon }: Spot) => Math.hypot(lat - 43.73, (lon + 7.48) * 0.72);
  return spots
    .filter((s) => s.mode === 'shore' && s.label.kind === 'place')
    .map(({ lat, lon, label }): Spot => ({ lat, lon, name: label.name }))
    .sort((p, q) => far(p) - far(q));
})();
export const SPOT: Spot = shore[0]!;
export const OTHER_SPOT: Spot = shore[1]!;
export const at = ({ lat, lon }: Spot): string => `${lat.toFixed(4)},${lon.toFixed(4)}`;
/** Address of the detail of a spot. */
export const DETAIL = `/?p=${at(SPOT)}&s=lubina&m=shore`;
