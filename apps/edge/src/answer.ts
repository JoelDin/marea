import { tidePorts } from '@marea/config';
import {
  type CacheOutcome,
  type ErrorCode,
  type Meta,
  type UtcMs,
  API,
  HEADER_AGE,
  HEADER_CACHE,
  isForecastTileId,
  isGroundTileId,
  utcMs,
} from '@marea/shared';
import { ServiceError, toServiceError, withDeadline } from '../../server/src/upstream/errors.ts';
import { type FetchLike } from '../../server/src/upstream/http.ts';
import serverPackage from '../../server/package.json' with { type: 'json' };
import { OWN_QUOTA, OwnGate } from './gate.ts';
import { OPEN_HOSTS } from './hosts.ts';
import { lanes } from './lanes.ts';
import { PublishedStore } from './published.ts';
import { type Services, createServices } from './services.ts';

const BASE = import.meta.env.BASE_URL;
/** Of apps/web/src/offline/cacheKeys.ts. The service worker keeps this cache within its size. */
const GROUND_CACHE = 'ground-v1';
const SIZE_HEADER = 'x-marea-size';
const DEADLINE_MS = 25_000;

const now = (): UtcMs => utcMs(Date.now());
const log = (message: string): void => {
  if (import.meta.env.DEV) console.warn(message);
};

/** Open-Meteo refuses the sixth request at the same time from one address. */
const inLane = lanes(4);
/** Only the sources that allow it. For the others the published copy is all there is. */
const openFetch: FetchLike = (address, init) => {
  const { host } = new URL(address);
  if (!OPEN_HOSTS.includes(host)) {
    return Promise.reject(new ServiceError('upstreamDown', `${host}: only through the published copies`));
  }
  // The headers of the server would start a cross-origin check that some of them refuse.
  return inLane(host, () =>
    fetch(address, { ...init, headers: {}, credentials: 'omit', referrerPolicy: 'no-referrer' }),
  );
};

let services: Promise<Services> | null = null;
const ready = (): Promise<Services> =>
  (services ??= createServices({
    store: new PublishedStore({ base: `${BASE}live/`, fetch: (url, init) => fetch(url, init), now }),
    dataDir: 'data',
    gate: (parts) => new OwnGate({ ...parts, ...OWN_QUOTA }),
    fetch: openFetch,
    now,
    log,
  }));
// Failures while there was no signal say nothing about the sources: their rests are forgotten.
globalThis.addEventListener('online', () => (services = null));

const headers = (fetchedAt: number, outcome: CacheOutcome) => ({
  [HEADER_AGE]: String(Math.max(0, Math.round((now() - fetchedAt) / 1000))),
  [HEADER_CACHE]: outcome,
});
const binary = (bytes: Uint8Array<ArrayBuffer>, more: Record<string, string>) =>
  new Response(bytes, { headers: { 'content-type': 'application/octet-stream', ...more } });
const nothing = () => new Response(null, { status: 204 });

const STATUS: Partial<Record<ErrorCode, number>> = {
  badRequest: 400,
  notFound: 404,
  outsideCoverage: 404,
  rateLimited: 429,
  upstreamInvalid: 502,
  timeout: 504,
};

/** The addresses of the server's API, answered here. Same shapes and headers as apps/server/src/http/app.ts. */
async function route(url: URL): Promise<Response> {
  const s = await ready();
  const path = url.pathname;
  const param = (name: string) => url.searchParams.get(name) ?? '';

  if (path === API.meta()) {
    const meta: Meta = {
      version: serverPackage.version,
      mode: 'live',
      now: now(),
      fixedNow: null,
      basemapTiles: 'https://tiles.openfreemap.org/planet',
      budgetExhausted: s.budgetExhausted(),
    };
    return Response.json(meta);
  }
  if (path === API.warnings()) {
    const { report, outcome } = await s.warnings.report();
    const at = report.status === 'available' ? report.fetchedAt : (report.lastKnown?.fetchedAt ?? now());
    return Response.json(report, { headers: headers(at, outcome) });
  }
  const forecast = /^\/api\/v1\/forecast\/([^/]+)\.bin$/.exec(path)?.[1];
  if (forecast !== undefined && isForecastTileId(forecast)) {
    const tile = await withDeadline(s.forecast.tile(forecast), DEADLINE_MS);
    return binary(tile.bytes, headers(tile.fetchedAt, tile.outcome));
  }
  const portId = /^\/api\/v1\/tides\/port\/(\d{1,3})$/.exec(path)?.[1];
  if (portId !== undefined) {
    const port = tidePorts().find((p) => String(p.id) === portId);
    if (!port) throw new ServiceError('notFound', 'tide port');
    const from = utcMs(Date.parse(`${param('from')}T00:00:00Z`));
    const { series, outcome } = await withDeadline(
      s.tides.port(port, from, Number(param('days'))),
      DEADLINE_MS,
    );
    return Response.json(series, { headers: headers(series.fetchedAt, outcome) });
  }
  const node = /^\/api\/v1\/tides\/model\/(-?\d{1,3})_(-?\d{1,3})$/.exec(path);
  if (node) {
    const at = { row: Number(node[1]), col: Number(node[2]) };
    const { series, outcome } = await withDeadline(s.tides.model(at), DEADLINE_MS);
    return Response.json(series, { headers: headers(series.fetchedAt, outcome) });
  }
  const satellite = /^\/api\/v1\/satellite\/([^/]+)$/.exec(path)?.[1];
  if (satellite !== undefined && isForecastTileId(satellite)) {
    const got = await withDeadline(s.satellite.tile(satellite), DEADLINE_MS).catch(() => null);
    if (!got) return nothing();
    return Response.json(got.tile, { headers: headers(got.tile.fetchedAt, got.outcome) });
  }
  if (path === '/api/v1/geocode') {
    const near = { lat: Number(param('lat')), lon: Number(param('lon')) };
    const got = await withDeadline(s.geocode.search(param('q'), near), DEADLINE_MS);
    return Response.json(got.answer, { headers: headers(got.fetchedAt, got.outcome) });
  }
  const ground = /^\/tiles\/v1\/(seafloor|coast)\/([^/]+)\.bin$/.exec(path);
  if (ground && isGroundTileId(ground[2]!)) {
    const tile = await withDeadline(
      s.ground.tile(ground[1] as 'seafloor' | 'coast', ground[2]),
      DEADLINE_MS * 2,
    );
    if (tile.kind === 'nothing') return nothing();
    if (tile.fetchedAt === null) return binary(tile.bytes, {});
    const answer = binary(tile.bytes, {
      ...headers(tile.fetchedAt, 'hit'),
      [SIZE_HEADER]: String(tile.bytes.length),
    });
    await keepGround(path, answer.clone());
    return answer;
  }
  throw new ServiceError('notFound', 'route');
}

const groundKey = (path: string) => BASE + path.slice(1);
/** Depth worked out here, outside Galicia, is slow to make: it stays on the device as the other tiles do. */
async function keepGround(path: string, answer: Response): Promise<void> {
  try {
    await (await caches.open(GROUND_CACHE)).put(groundKey(path), answer);
  } catch {
    // Without storage it is worked out again next time.
  }
}
async function savedGround(path: string): Promise<Response | undefined> {
  if (!path.startsWith('/tiles/') || typeof caches === 'undefined') return undefined;
  return caches.match(groundKey(path)).catch(() => undefined);
}

/** Answers `/api/` and `/tiles/` as the server would. Rejects without signal, as `fetch` does. */
export async function answer(address: string): Promise<Response> {
  const url = new URL(address, 'http://edge');
  const saved = await savedGround(url.pathname);
  if (saved) return saved;
  if (!navigator.onLine) throw new TypeError('no connection');
  try {
    return await route(url);
  } catch (e) {
    const { code, message, retryAfter } = toServiceError(e);
    log(`${url.pathname}: ${message}`);
    if (!navigator.onLine) throw new TypeError('no connection', { cause: e });
    return Response.json(
      { error: { code, ...(retryAfter === undefined ? {} : { retryAfter }) } },
      { status: STATUS[code] ?? 503 },
    );
  }
}
