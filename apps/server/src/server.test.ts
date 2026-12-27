import { request as rawRequest } from 'node:http';
import { type AddressInfo } from 'node:net';
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  type ForecastTile,
  type ForecastVariable,
  type Meta,
  type TideSeries,
  type UtcMs,
  type WarningsReport,
  API,
  FORECAST_GROUPS,
  FORECAST_VARIABLES,
  HEADER_AGE,
  HEADER_CACHE,
  HOUR,
  decodeCoastTile,
  decodeForecastTile,
  gunzipBytes,
  gzipBytes,
  hourIndexIn,
  nodeIndexIn,
  parseInstant,
  parseOpenMeteoGmt,
  parseWith,
  readForecast,
  toCivil,
  utcMs,
  zApiError,
  zSatelliteTile,
  zTideSeries,
  zWarningsReport,
} from '@marea/shared';
import { parseTideTable } from '@marea/tides';
import { describe, expect, it, onTestFinished, vi } from 'vitest';
import { type ServerConfig, readConfig } from './config.ts';
import { RATE_LIMITS, RateLimiter, addressKey, chargeOnce, clientAddress } from './http/rateLimit.ts';
import { type ServerOptions, createMareaServer } from './server.ts';
import { NOW, clock, fixture, quiet, tempDir } from './testing.ts';
import { type FetchLike } from './upstream/http.ts';
import { MockProviders, SCENARIOS, type Scenario } from './upstream/mock.ts';

const TILE = 'f_87_-15';
const XOVE = { row: 524, col: -90 };

async function start(o: Partial<ServerOptions> & { env?: Record<string, string> } = {}) {
  const { env, ...rest } = o;
  const config: ServerConfig = readConfig({ PORT: '0', MAREA_MODE: 'mock', ...env });
  const providers = new Map<Scenario, MockProviders>();
  const server = createMareaServer({
    config,
    log: quiet,
    onProviders: (s, p) => providers.set(s, p),
    ...rest,
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  const { port } = server.address() as AddressInfo;
  const stop = () =>
    new Promise<void>((done) => {
      server.close(() => done());
      server.closeAllConnections();
    });
  onTestFinished(stop);
  const get = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
    fetch(`http://127.0.0.1:${port}${path}`, { headers, method });
  const as = (scenario: Scenario) => ({ 'x-marea-scenario': scenario });
  const tile = async (headers: Record<string, string> = {}): Promise<ForecastTile> => {
    const r = await get(API.forecast(TILE), headers);
    expect(r.status).toBe(200);
    return decodeForecastTile(await gunzipBytes(new Uint8Array(await r.arrayBuffer())));
  };
  return { get, as, tile, port, stop, providers };
}
/** Live mode with the samples in place of the internet, and a clock moved by hand. */
async function startLive(o: { fetch?: FetchLike; dir?: string; time?: ReturnType<typeof clock> } = {}) {
  const time = o.time ?? clock();
  const samples = new MockProviders(join(import.meta.dirname, '../../../fixtures'), 'normal', time.now);
  const asked = vi.fn<FetchLike>(o.fetch ?? samples.fetch);
  const dir = o.dir ?? (await tempDir());
  const s = await start({
    env: { MAREA_MODE: 'live', MAREA_CACHE_DIR: dir },
    fetch: asked,
    now: time.now,
    sleep: () => Promise.resolve(),
  });
  return { ...s, time, asked, samples, dir };
}
const errorOf = async (r: Response) => {
  const e = parseWith(zApiError, await r.json());
  return e.ok ? e.value.error.code : 'not an api error';
};
const at = (t: ForecastTile, v: ForecastVariable, when: UtcMs, node = XOVE) =>
  readForecast(t, v, nodeIndexIn(t, node), hourIndexIn(t.header, when));

describe('mock mode', () => {
  it('answers everything from the committed samples, labelled as such, without a single unknown address', async () => {
    const s = await start();
    const meta = (await (await s.get(API.meta())).json()) as Meta;
    expect(meta).toMatchObject({
      mode: 'mock',
      fixedNow: NOW,
      now: NOW,
      basemapTiles: '/basemap/tiles.json',
    });
    const paths = [
      API.forecast(TILE),
      API.tidePort(6, '2026-12-24', 31),
      API.tideModel(524, -78),
      API.warnings(),
      API.satellite(TILE),
      API.geocode('Xove', 43.7, -7.5),
    ];
    for (const path of paths) {
      const r = await s.get(path);
      expect([path, r.status, r.headers.get(HEADER_CACHE)]).toEqual([path, 200, 'sample']);
      expect(r.headers.get(HEADER_AGE)).toBe('0');
      expect(r.headers.get('cache-control')).toBe('private, max-age=60');
      expect(r.headers.get('etag')).toMatch(/^"/);
    }
    expect((await s.tile()).header.origin).toBe('sample');
    expect(s.providers.get('normal')!.unknown).toEqual([]);
  });

  it('gives the values of the sample, in our units, at their hour', async () => {
    const s = await start();
    const t = await s.tile();
    const marine = JSON.parse(fixture('open-meteo/marine-hourly-all-vars-xove.json')) as {
      hourly: Record<string, number[]> & { time: string[] };
    };
    let compared = 0;
    for (const v of ['waveHeight', 'wavePeriod', 'waveFrom', 'seaTemperature'] as const) {
      marine.hourly.time.forEach((time, i) => {
        const hour = hourIndexIn(t.header, parseOpenMeteoGmt(time));
        if (hour >= t.header.hours) return;
        const expected = marine.hourly[FORECAST_VARIABLES[v].upstream]![i]!;
        expect(readForecast(t, v, nodeIndexIn(t, XOVE), hour)).toBeCloseTo(expected, 5);
        compared++;
      });
    }
    expect(compared).toBeGreaterThan(800);
    // Hours the sample does not have are missing, not made up.
    expect(at(t, 'waveHeight', parseInstant('2026-12-24T12:00Z'))).toBeNull();
    const air = JSON.parse(fixture('open-meteo/forecast-hourly-xove.json')) as {
      hourly: Record<string, number[]> & { time: string[] };
    };
    const i = air.hourly.time.indexOf('2026-12-28T12:00');
    // The sample is in km/h.
    expect(at(t, 'windSpeed', parseInstant('2026-12-28T12:00Z'))).toBeCloseTo(
      air.hourly['wind_speed_10m']![i]! / 3.6,
      1,
    );
  });

  it('keeps the scenarios apart', async () => {
    const s = await start();
    const height = async (scenario: Scenario) =>
      at(await s.tile(s.as(scenario)), 'waveHeight', parseInstant('2026-12-28T12:00Z'))!;
    const [calm, normal, storm, again] = [
      await height('calm'),
      await height('normal'),
      await height('storm'),
      await height('normal'),
    ];
    expect(calm).toBeLessThan(normal);
    expect(storm).toBeGreaterThan(normal);
    expect(again).toBe(normal);
    // An outage in one does not open the circuits of another.
    expect((await s.get(API.forecast(TILE), s.as('upstreamDown'))).status).toBe(503);
    expect((await s.get(API.satellite(TILE))).status).toBe(200);
  });

  it.each<[Scenario, number, string]>([
    ['upstreamDown', 503, 'upstreamDown'],
    ['html200', 502, 'upstreamInvalid'],
    ['budget', 503, 'budgetExhausted'],
  ])('%s: the forecast fails with %i %s and warnings never say "none"', async (scenario, status, code) => {
    const s = await start();
    const r = await s.get(API.forecast(TILE), s.as(scenario));
    expect(r.status).toBe(status);
    expect(await errorOf(r)).toBe(code);
    if (scenario === 'budget') return;
    const w = (await (await s.get(API.warnings(), s.as(scenario))).json()) as WarningsReport;
    expect(w).toMatchObject({ status: 'unavailable', lastKnown: null });
  });
  it('allNull: the sea is missing, the weather is not', async () => {
    const s = await start();
    const t = await s.tile(s.as('allNull'));
    expect(at(t, 'waveHeight', NOW)).toBeNull();
    expect(at(t, 'windSpeed', NOW)).not.toBeNull();
    expect(t.header.groups.waves.sources.every((x) => x === null)).toBe(true);
  });
  it('staleDay: every copy is 26 hours old', async () => {
    const s = await start();
    const r = await s.get(API.forecast(TILE), s.as('staleDay'));
    expect(r.headers.get(HEADER_AGE)).toBe(String(26 * 3600));
    const w = (await (await s.get(API.warnings(), s.as('staleDay'))).json()) as WarningsReport;
    expect(w).toMatchObject({ status: 'unavailable', lastKnown: { fetchedAt: NOW - 26 * HOUR } });
  });
  it('orangeWarning: AEMET fails and MeteoAlarm has one for today', async () => {
    const s = await start();
    const w = parseWith(zWarningsReport, await (await s.get(API.warnings(), s.as('orangeWarning'))).json());
    expect(w).toMatchObject({
      ok: true,
      value: { status: 'available', source: 'meteoalarm', warnings: [{ level: 'orange', type: 'coastal' }] },
    });
  });
  it('refuses unknown scenarios, and the header means nothing in other modes', async () => {
    const s = await start();
    expect((await s.get(API.meta(), { 'x-marea-scenario': 'nope' })).status).toBe(400);
    expect(SCENARIOS).toHaveLength(11);
    const demo = await start({ env: { MAREA_MODE: 'demo' } });
    const r = await demo.get(API.forecast(TILE), demo.as('upstreamDown'));
    expect([r.status, r.headers.get(HEADER_CACHE)]).toEqual([200, 'sample']);
    expect(await (await demo.get(API.meta())).json()).toMatchObject({ mode: 'demo', fixedNow: NOW });
  });
  it('serves the sample map with addresses of this server', async () => {
    const s = await start();
    const map = (await (await s.get('/basemap/tiles.json')).json()) as { tiles: string[] };
    expect(map.tiles).toEqual([`http://127.0.0.1:${s.port}/basemap/{z}/{x}/{y}.pbf`]);
    expect((await s.get('/basemap/14/7851/5975.pbf')).status).toBe(200);
    expect((await s.get('/basemap/14/1/1.pbf')).status).toBe(204);
  });
});

describe('tides', () => {
  it('gives the official table to the minute, across the new year', async () => {
    const s = await start();
    for (const [port, file] of [
      [1, 'coruna'],
      [3, 'vigo'],
    ] as const) {
      const r = parseWith(zTideSeries, await (await s.get(API.tidePort(port, '2026-12-27', 7))).json());
      if (!r.ok) throw new Error(r.issues.join());
      const table = parseTideTable(
        JSON.parse(fixture(`meteogalicia/mareas-${file}-2026-12-27_2027-01-02.json`)),
        {
          portId: port,
          first: '2026-12-27',
          last: '2027-01-02',
        },
      );
      if (!table.ok) throw new Error('fixture');
      const mine = new Set(r.value.turns.map((x) => `${x.t} ${x.kind} ${x.height}`));
      expect(table.value.length).toBeGreaterThan(24);
      expect(table.value.filter((x) => !mine.has(`${x.t} ${x.kind} ${x.height}`))).toEqual([]);
    }
  });
  it('falls back to the model, marked as such, when the table cannot be read', async () => {
    const base = await startLive();
    const s = await startLive({
      fetch: (url, init) =>
        url.includes('meteogalicia')
          ? Promise.resolve(new Response('<html>', { headers: { 'content-type': 'text/html' } }))
          : base.samples.fetch(url, init),
    });
    const r = await s.get(API.tidePort(1, '2026-12-27', 7));
    const series = (await r.json()) as TideSeries;
    expect(series.source).toMatchObject({ kind: 'model', shiftSource: 'default' });
    // Near the official time all the same: high water of 27 December at A Coruna.
    const official = (await (await base.get(API.tidePort(1, '2026-12-27', 7))).json()) as TideSeries;
    const near = (x: TideSeries['turns'][number]) =>
      Math.min(...series.turns.filter((y) => y.kind === x.kind).map((y) => Math.abs(y.t - x.t)));
    const inside = official.turns.filter((x) => x.t >= official.from && x.t <= official.to);
    expect(Math.max(...inside.map(near))).toBeLessThan(40 * 60_000);
    expect(toCivil(official.from).month).toBe(12);
  });
});

describe('live mode', () => {
  it('keeps its copies through a restart and asks nobody again', async () => {
    const dir = await tempDir();
    const a = await startLive({ dir });
    const before = await (await a.get(API.forecast(TILE))).arrayBuffer();
    const calls = a.asked.mock.calls.length;
    expect(calls).toBeGreaterThan(0);
    await vi.waitFor(async () => {
      const b = await startLive({ dir });
      const r = await b.get(API.forecast(TILE));
      expect(r.headers.get(HEADER_CACHE)).toBe('hit');
      expect(Buffer.from(await r.arrayBuffer()).equals(Buffer.from(before))).toBe(true);
      expect(b.asked).not.toHaveBeenCalled();
    });
  });

  it('through an outage it goes on with the copy and says its age; a bad answer never replaces it', async () => {
    let broken = false;
    const time = clock();
    const { samples } = await startLive({ time });
    const page = fixture('basemap/error-aemet-request-rejected-200.html');
    const s = await startLive({
      time,
      fetch: (url, init) => (broken ? Promise.resolve(new Response(page)) : samples.fetch(url, init)),
    });
    const first = await s.tile();
    broken = true;
    time.advance(20 * HOUR);
    const r = await s.get(API.forecast(TILE));
    expect(r.headers.get(HEADER_AGE)).toBe(String(20 * 3600));
    expect(r.headers.get(HEADER_CACHE)).toBe('stale');
    const later = decodeForecastTile(await gunzipBytes(new Uint8Array(await r.arrayBuffer())));
    const when = parseInstant('2026-12-29T00:00Z');
    expect(at(later, 'waveHeight', when)).toBe(at(first, 'waveHeight', when));
  });

  it('sends the tile without the group that failed', async () => {
    const { samples } = await startLive();
    const s = await startLive({
      fetch: (url, init) =>
        url.startsWith('https://api.open-meteo.com')
          ? Promise.resolve(
              new Response(fixture('open-meteo/forecast-error-invalid-variable.json'), { status: 400 }),
            )
          : samples.fetch(url, init),
    });
    const { header } = await s.tile();
    expect(FORECAST_GROUPS.map((g) => header.groups[g].fetchedAt)).toEqual([NOW, NOW, null]);
  });

  it('warnings: known ones stay after an outage until they expire', async () => {
    const time = clock();
    const orange = new MockProviders(
      join(import.meta.dirname, '../../../fixtures'),
      'orangeWarning',
      time.now,
    );
    let broken = false;
    const s = await startLive({
      time,
      fetch: (url, init) => (broken ? Promise.reject(new TypeError('down')) : orange.fetch(url, init)),
    });
    const ask = async () => (await (await s.get(API.warnings())).json()) as WarningsReport;
    expect(await ask()).toMatchObject({ status: 'available', warnings: [{ level: 'orange' }] });
    broken = true;
    time.advance(3 * HOUR);
    expect(await ask()).toMatchObject({
      status: 'unavailable',
      lastKnown: { warnings: [{ level: 'orange' }] },
    });
    time.advance(40 * HOUR);
    expect(await ask()).toMatchObject({ status: 'unavailable', lastKnown: { warnings: [] } });
  });

  it('marks as "across land" the nodes whose water is behind it, not those with an inland centre', async () => {
    const dir = await tempDir();
    await mkdir(join(dir, 'v1'));
    const list = (behind: number) =>
      JSON.stringify({
        version: 1,
        attribution: [],
        nodes: [[XOVE.row, XOVE.col]],
        marineCells: {
          checked: '2026-12-27',
          fields: ['lat', 'lon', 'km', 'acrossLand', 'waterBehindLand'],
          sources: [[43.875, -7.45833, 18.5, true, behind]],
        },
      });
    for (const [behind, expected] of [
      [0.06, false],
      [0.9, true],
    ] as const) {
      await writeFile(join(dir, 'v1', 'nodes.json'), list(behind));
      const s = await start({ dataDir: dir });
      const t = await s.tile();
      const source = t.header.groups.waves.sources[nodeIndexIn(t, XOVE)];
      expect(source).toMatchObject({ acrossLand: expected });
    }
  });
});

describe('ground', () => {
  it('gives committed tiles, and "nothing here" for the rest of Galicia', async () => {
    const s = await start();
    const r = await s.get(API.coast('1_46_172'));
    expect(r.status).toBe(200);
    const coast = decodeCoastTile(await gunzipBytes(new Uint8Array(await r.arrayBuffer())));
    expect(coast.header.id).toBe('1_46_172');
    const data = await tempDir();
    const empty = await start({ dataDir: data });
    expect((await empty.get(API.coast('1_46_172'))).status).toBe(204);
    await mkdir(join(data, 'tiles/v1/coast'), { recursive: true });
    await writeFile(join(data, 'tiles/v1/coast/1_46_172.bin'), await gzipBytes(new Uint8Array(3)));
    expect((await empty.get(API.coast('1_46_172'))).status).toBe(200);
  });
});

describe('what visitors may send', () => {
  it.each([
    '/api/v1/forecast/f_087_-15.bin',
    '/api/v1/forecast/f_9999_0.bin',
    '/api/v1/forecast/..%2f..%2fetc.bin',
    `${API.forecast(TILE)}?x=1`,
    '/api/v1/tides/port/6?from=2026-02-30&days=5',
    '/api/v1/tides/port/6?from=2026-12-27&days=32',
    '/api/v1/tides/port/6?from=2026-12-27&days=0',
    '/api/v1/tides/port/6?from=2020-01-01&days=5',
    '/api/v1/tides/port/6?from=2026-12-27&days=5&days=6',
    '/api/v1/tides/port/6',
    '/api/v1/tides/model/052_-91',
    '/api/v1/geocode?q=x&lat=43&lon=-7',
    '/api/v1/geocode?q=Xove&lat=NaN&lon=-7',
    `/api/v1/geocode?q=${'x'.repeat(81)}&lat=43&lon=-7`,
    '/tiles/v1/coast/9_1_1.bin',
  ])('400 for %s', async (path) => {
    const s = await start();
    const r = await s.get(path);
    expect([r.status, await errorOf(r)]).toEqual([400, 'badRequest']);
    expect(s.providers.get('normal')?.calls ?? []).toEqual([]);
  });
  it('404 and 405 for the rest', async () => {
    const s = await start();
    expect((await s.get('/api/v1/tides/port/99?from=2026-12-27&days=5')).status).toBe(404);
    expect(await errorOf(await s.get(API.tideModel(5, 5)))).toBe('outsideCoverage');
    expect((await s.get('/api/v2/x')).status).toBe(404);
    expect((await s.get(API.meta(), {}, 'POST')).status).toBe(405);
    expect((await s.get('/', {}, 'DELETE')).status).toBe(405);
  });
  it('limits each address, but not the copies already saved', async () => {
    const s = await startLive();
    const path = (i: number) => API.geocode(`place ${i}`, 43.7, -7.5);
    for (let i = 0; i < RATE_LIMITS.upstream; i++) expect((await s.get(path(i))).status).toBe(200);
    const refused = await s.get(path(999));
    expect(refused.status).toBe(429);
    expect(Number(refused.headers.get('retry-after'))).toBeGreaterThan(0);
    expect((await s.get(path(0))).status).toBe(200);
    for (let i = 0; i < RATE_LIMITS.api; i++) await s.get(API.meta());
    expect((await s.get(API.meta())).status).toBe(429);
  });
  it('does not count what it refuses, nor joins two allowances where one minute ends', () => {
    let now = 0;
    const limiter = new RateLimiter(() => now);
    const allowed = (n: number) => {
      let ok = 0;
      for (let i = 0; i < n; i++)
        try {
          limiter.take('upstream', 'a');
          ok++;
        } catch {
          // Refused.
        }
      return ok;
    };
    now = 59_000;
    expect(allowed(400)).toBe(RATE_LIMITS.upstream);
    now = 61_000;
    expect(allowed(60)).toBeLessThan(5);
    // Many refusals later the day is still open.
    now = 59_000 + 120_000;
    expect(allowed(60)).toBe(RATE_LIMITS.upstream);
  });
  it('charges a request of several loads once, also when it is refused', () => {
    let calls = 0;
    const once = chargeOnce(() => {
      calls++;
      throw new Error('refused');
    });
    for (let i = 0; i < 3; i++) expect(once).toThrow('refused');
    expect(calls).toBe(1);
  });
  it('has no model tide where a port has a table', async () => {
    const s = await start();
    expect(await errorOf(await s.get(API.tideModel(524, -90)))).toBe('notFound');
  });
  it('believes X-Forwarded-For only as far as our own proxies', () => {
    expect(clientAddress('10.0.0.1', '1.1.1.1, 2.2.2.2', 0)).toBe('10.0.0.1');
    expect(clientAddress('10.0.0.1', '1.1.1.1, 2.2.2.2', 1)).toBe('2.2.2.2');
    expect(clientAddress('10.0.0.1', undefined, 1)).toBe('10.0.0.1');
    expect(addressKey('::ffff:9.9.9.9')).toBe('9.9.9.9');
    expect(addressKey('2001:db8:1:2:3:4:5:6')).toBe(addressKey('2001:db8:1:2::1'));
    expect(addressKey('2001:db8:1:2::1')).not.toBe(addressKey('2001:db8:1:3::1'));
  });
});

describe('the built app', () => {
  const app = async () => {
    const dir = await tempDir();
    await mkdir(join(dir, 'dist/assets'), { recursive: true });
    await writeFile(join(dir, 'secret.txt'), 'secret');
    await writeFile(join(dir, 'dist/index.html'), '<!doctype html><title>app</title>');
    await writeFile(join(dir, 'dist/sw.js'), 'self');
    await writeFile(join(dir, 'dist/.env'), 'KEY=1');
    await writeFile(join(dir, 'dist/assets/main-Ab3dEf9h.js'), `"${'x'.repeat(3000)}"`);
    return start({ webDir: join(dir, 'dist') });
  };
  it('sends the security headers with everything', async () => {
    const s = await app();
    for (const path of ['/', API.meta(), '/nothing.js', '/assets/main-Ab3dEf9h.js']) {
      const { headers } = await s.get(path);
      const csp = headers.get('content-security-policy') ?? '';
      expect(csp).toContain("default-src 'self'; script-src 'self'; worker-src 'self'");
      expect(csp).toContain("object-src 'none'; base-uri 'none'; frame-ancestors 'none'");
      expect(csp).not.toMatch(/unsafe-eval|script-src[^;]*unsafe/);
      expect(headers.get('x-content-type-options')).toBe('nosniff');
      expect(headers.get('referrer-policy')).toBe('no-referrer');
      expect(headers.get('permissions-policy')).toBe('geolocation=(self), camera=(), microphone=()');
    }
  });
  it('writes the clock of the example data into the page, and nothing in live mode', async () => {
    const dir = await tempDir();
    await writeFile(join(dir, 'index.html'), '<!doctype html><html lang="es"></html>');
    const page = async (MAREA_MODE: 'mock' | 'live') =>
      (
        await (await start({ webDir: dir, env: { MAREA_MODE, MAREA_CACHE_DIR: await tempDir() } })).get('/')
      ).text();
    expect(await page('mock')).toMatch(/<html data-sample="\d{13}" lang="es">/);
    expect(await page('live')).toContain('<html lang="es">');
  });
  it('gives the app for its own addresses, and 404 for missing files', async () => {
    const s = await app();
    const page = await s.get('/ajustes?p=43.73,-7.48');
    expect([page.status, page.headers.get('cache-control')]).toEqual([200, 'no-cache']);
    expect(await page.text()).toContain('app');
    expect((await s.get('/sw.js')).headers.get('cache-control')).toBe('no-cache');
    expect((await s.get('/old.js')).status).toBe(404);
  });
  it('compresses, lets browsers keep hashed files, and answers 304', async () => {
    const s = await app();
    const path = '/assets/main-Ab3dEf9h.js';
    const r = await s.get(path, { 'accept-encoding': 'br' });
    expect(r.headers.get('content-encoding')).toBe('br');
    expect(r.headers.get('cache-control')).toContain('immutable');
    expect(Number(r.headers.get('content-length'))).toBeLessThan(200);
    expect(await r.text()).toHaveLength(3002);
    const again = await s.get(path, { 'accept-encoding': 'br', 'if-none-match': r.headers.get('etag')! });
    expect(again.status).toBe(304);
    const head = await s.get(path, {}, 'HEAD');
    expect([head.status, (await head.arrayBuffer()).byteLength]).toEqual([200, 0]);
  });
  it('never leaves its folder', async () => {
    const s = await app();
    // Sent raw: fetch would tidy the dots up.
    const raw = (path: string) =>
      new Promise<string>((done, fail) => {
        rawRequest({ host: '127.0.0.1', port: s.port, path }, (res) => {
          let text = `${res.statusCode} `;
          res.on('data', (b: Buffer) => (text += b.toString())).on('end', () => done(text));
        })
          .on('error', fail)
          .end();
      });
    for (const path of [
      '/../secret.txt',
      '/%2e%2e/secret.txt',
      '/..%2fsecret.txt',
      '/assets/..%5c..%5csecret.txt',
      '/data/v1/..%2f..%2fpackage.json',
      '//etc/passwd.txt',
      '/.env',
      '/%00.txt',
    ]) {
      const text = await raw(path);
      expect(text).not.toContain('secret');
      expect(text).toMatch(/^(404|400) /);
    }
  });
});

it('satellite answers keep the shared shape and dates from the sample', async () => {
  const s = await start();
  const r = parseWith(zSatelliteTile, await (await s.get(API.satellite(TILE))).json());
  if (!r.ok) throw new Error(r.issues.join());
  const dates = r.value.nodes.flatMap((n) => (n.chlorophyllDate === null ? [] : [n.chlorophyllDate]));
  expect(dates.length).toBeGreaterThan(0);
  expect(dates.every((d) => d <= NOW && d > utcMs(NOW - 21 * 24 * HOUR))).toBe(true);
});
