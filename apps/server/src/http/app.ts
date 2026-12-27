import { type IncomingMessage, type ServerResponse } from 'node:http';
import { join } from 'node:path';
import { tidePorts } from '@marea/config';
import {
  type CacheOutcome,
  type Meta,
  type UtcMs,
  API,
  DAY,
  EUROPE_BOUNDS,
  inBounds,
  isForecastTileId,
  isGroundTileId,
  nodeCentre,
  utcMs,
} from '@marea/shared';
import { type Backend } from '../backend.ts';
import { ServiceError, toServiceError, withDeadline } from '../upstream/errors.ts';
import { type RateClass, type RateLimiter, clientAddress } from './rateLimit.ts';
import { dataHeaders, send, sendError, sendJson, SECURITY_HEADERS } from './respond.ts';
import { StaticFiles } from './static.ts';

export interface AppOptions {
  readonly mode: Meta['mode'];
  readonly version: string;
  /** Mock mode answers from another backend for each scenario. */
  readonly backend: (req: IncomingMessage) => Promise<Backend>;
  readonly dataDir: string;
  readonly webDir: string;
  /** Clock of the example data, or null in live mode. The page carries it, so that its notice is there from the start. */
  readonly sampleNow: UtcMs | null;
  /** Base map samples, mock mode only. */
  readonly basemap: ((req: IncomingMessage, res: ServerResponse, path: string) => Promise<void>) | null;
  readonly trustedProxies: number;
  /** null = no limits: tests in mock mode all come from one address. */
  readonly rateLimiter: RateLimiter | null;
  readonly log: (message: string) => void;
  /** Longest wait for a provider. The work goes on, and the next request finds the result. */
  readonly deadlineMs?: number;
}

const bad = (why: string) => new ServiceError('badRequest', why);

/** Exactly these names, each once. Unknown ones would let anybody fill the cache with variants. */
function query(url: URL, names: readonly string[]): string[] {
  const given = [...url.searchParams.keys()];
  if (given.length !== names.length || names.some((n) => !given.includes(n))) throw bad('query names');
  return names.map((n) => url.searchParams.get(n)!);
}
function numberIn(text: string, pattern: RegExp, min: number, max: number): number {
  const v = pattern.test(text) ? Number(text) : NaN;
  if (!(v >= min && v <= max)) throw bad('number');
  return v;
}

/** A month of hourly sea level is paid as almost three calls. */
const MODEL_TIDE_COST = 3;

export function createApp(o: AppOptions): (req: IncomingMessage, res: ServerResponse) => void {
  const { mode, log, deadlineMs = 25_000 } = o;
  const web = new StaticFiles(o.webDir, (name, bytes) =>
    o.sampleNow !== null && name === '/index.html'
      ? Buffer.from(bytes.toString('utf8').replace('<html ', `<html data-sample="${o.sampleNow}" `))
      : bytes,
  );
  const data = new StaticFiles(join(o.dataDir, 'v1'));
  const label = (outcome: CacheOutcome): CacheOutcome => (mode === 'live' ? outcome : 'sample');

  async function api(req: IncomingMessage, res: ServerResponse, url: URL, address: string): Promise<void> {
    const backend = await o.backend(req);
    const count = (kind: RateClass, cost?: number) => () => o.rateLimiter?.take(kind, address, cost);
    const fresh = count('upstream');
    const headers = (fetchedAt: number, outcome: CacheOutcome) =>
      dataHeaders(backend.now() - fetchedAt, label(outcome));
    const path = url.pathname;

    if (path === API.meta()) {
      query(url, []);
      const now = backend.now();
      const meta: Meta = {
        version: o.version,
        mode,
        now,
        fixedNow: mode === 'live' ? null : now,
        basemapTiles: o.basemap ? '/basemap/tiles.json' : 'https://tiles.openfreemap.org/planet',
        budgetExhausted: backend.budgetExhausted(),
      };
      return sendJson(req, res, meta, { 'cache-control': 'no-store' });
    }

    if (path === API.warnings()) {
      query(url, []);
      const { report, outcome } = await backend.warnings.report();
      const at =
        report.status === 'available' ? report.fetchedAt : (report.lastKnown?.fetchedAt ?? backend.now());
      return sendJson(req, res, report, headers(at, outcome));
    }

    const forecast = /^\/api\/v1\/forecast\/([^/]+)\.bin$/.exec(path)?.[1];
    if (forecast !== undefined) {
      query(url, []);
      if (!isForecastTileId(forecast)) throw bad('tile id');
      const tile = await withDeadline(backend.forecast.tile(forecast, fresh), deadlineMs);
      return send(req, res, {
        type: 'application/octet-stream',
        body: tile.bytes,
        headers: headers(tile.fetchedAt, tile.outcome),
      });
    }

    const portId = /^\/api\/v1\/tides\/port\/(\d{1,3})$/.exec(path)?.[1];
    if (portId !== undefined) {
      const [from, days] = query(url, ['from', 'days']) as [string, string];
      const port = tidePorts().find((p) => String(p.id) === portId);
      if (!port) throw new ServiceError('notFound', 'tide port');
      const start = /^\d{4}-\d{2}-\d{2}$/.test(from) ? Date.parse(`${from}T00:00:00Z`) : NaN;
      // Date.parse turns 2026-02-30 into March.
      if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== from) throw bad('day');
      if (Math.abs(start - backend.now()) > 62 * DAY) throw bad('day too far');
      const n = numberIn(days, /^\d{1,2}$/, 1, 31);
      const { series, outcome } = await withDeadline(
        backend.tides.port(port, utcMs(start), n, fresh),
        deadlineMs,
      );
      return sendJson(req, res, series, headers(series.fetchedAt, outcome));
    }

    const node = /^\/api\/v1\/tides\/model\/(-?\d{1,3})_(-?\d{1,3})$/.exec(path);
    if (node) {
      query(url, []);
      const at = { row: Number(node[1]), col: Number(node[2]) };
      if (`${at.row}_${at.col}` !== `${node[1]}_${node[2]}`) throw bad('node');
      if (!inBounds(nodeCentre(at), EUROPE_BOUNDS)) throw new ServiceError('outsideCoverage', 'node');
      const { series, outcome } = await withDeadline(
        backend.tides.model(at, count('upstream', MODEL_TIDE_COST)),
        deadlineMs,
      );
      return sendJson(req, res, series, headers(series.fetchedAt, outcome));
    }

    const satellite = /^\/api\/v1\/satellite\/([^/]+)$/.exec(path)?.[1];
    if (satellite !== undefined) {
      query(url, []);
      if (!isForecastTileId(satellite)) throw bad('tile id');
      const got = await withDeadline(backend.satellite.tile(satellite, fresh), deadlineMs).catch(
        (e: unknown) => {
          log(`satellite/${satellite}: ${String(e)}`);
          return null;
        },
      );
      // An extra that the index does without. Not an error status: browsers write those to the console.
      if (!got) return void res.writeHead(204, { ...SECURITY_HEADERS, 'cache-control': 'no-store' }).end();
      const { tile, outcome } = got;
      return sendJson(req, res, tile, headers(tile.fetchedAt, outcome));
    }

    if (path === '/api/v1/geocode') {
      const [q, lat, lon] = query(url, ['q', 'lat', 'lon']) as [string, string, string];
      const length = [...q.trim()].length;
      if (length < 2 || length > 80 || /\p{Cc}/u.test(q)) throw bad('q');
      const decimal = /^-?\d{1,3}(\.\d{1,6})?$/;
      const near = { lat: numberIn(lat, decimal, -90, 90), lon: numberIn(lon, decimal, -180, 180) };
      const { answer, fetchedAt, outcome } = await withDeadline(
        backend.geocode.search(q, near, fresh),
        deadlineMs,
      );
      return sendJson(req, res, answer, headers(fetchedAt, outcome));
    }
    throw new ServiceError('notFound', 'route');
  }

  async function handle(req: IncomingMessage, res: ServerResponse): Promise<void> {
    let url: URL;
    try {
      // The host sent by the visitor is not used for anything.
      url = new URL(`http://server${req.url?.startsWith('/') ? req.url : '/'}`);
    } catch {
      throw bad('address');
    }
    const path = url.pathname;
    const forwarded = req.headers['x-forwarded-for'];
    const address = clientAddress(
      req.socket.remoteAddress,
      Array.isArray(forwarded) ? forwarded.join(',') : forwarded,
      o.trustedProxies,
    );
    if (path.startsWith('/api/')) {
      o.rateLimiter?.take('api', address);
      if (req.method !== 'GET') return sendError(res, { code: 'badRequest', retryAfter: undefined }, 405);
      return api(req, res, url, address);
    }
    o.rateLimiter?.take('files', address);
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return sendError(res, { code: 'badRequest', retryAfter: undefined }, 405);
    }

    const ground = /^\/tiles\/v1\/(seafloor|coast)\/([^/]+)\.bin$/.exec(path);
    if (ground) {
      const [, kind, id] = ground as unknown as [string, 'seafloor' | 'coast', string];
      if (!isGroundTileId(id)) throw bad('tile id');
      const backend = await o.backend(req);
      const count = () => o.rateLimiter?.take('build', address);
      const tile = await withDeadline(backend.ground.tile(kind, id, count), deadlineMs * 2);
      if (tile.kind === 'nothing') {
        // Known to be empty. Not a 404: browsers write those to the console, and nothing is wrong here.
        res
          .writeHead(204, {
            ...SECURITY_HEADERS,
            ...dataHeaders(0, label('hit')),
            'cache-control': 'public, max-age=3600',
          })
          .end();
        return;
      }
      const built = tile.fetchedAt === null ? {} : dataHeaders(backend.now() - tile.fetchedAt, label('hit'));
      return send(req, res, {
        type: 'application/octet-stream',
        body: tile.bytes,
        headers: { ...built, 'cache-control': 'public, max-age=86400' },
      });
    }
    if (path.startsWith('/tiles/')) throw new ServiceError('notFound', path);
    if (path.startsWith('/data/')) {
      const rest = path.slice('/data/v1'.length);
      const found =
        path.startsWith('/data/v1/') &&
        path.endsWith('.json') &&
        (await data.serve(req, res, rest, 'public, max-age=3600'));
      if (!found) throw new ServiceError('notFound', path);
      return;
    }
    if (path.startsWith('/basemap/')) {
      if (!o.basemap) throw new ServiceError('notFound', path);
      return o.basemap(req, res, path);
    }

    if (path !== '/') {
      // Vite puts a hash of the content in these names.
      const hashed = /^\/assets\/.+-[\w-]{8,}\.\w+$/.test(path);
      if (await web.serve(req, res, path, hashed ? 'public, max-age=31536000, immutable' : 'no-cache'))
        return;
      // A missing file is an error; any other address belongs to the app, which draws it.
      if (/\.[^/]*$/.test(path)) throw new ServiceError('notFound', path);
    }
    if (!(await web.serve(req, res, '/index.html', 'no-cache'))) {
      throw new ServiceError('notFound', 'the app is not built: run npm run build');
    }
  }

  return (req, res) => {
    handle(req, res).catch((e: unknown) => {
      const error = toServiceError(e);
      if (error.code === 'internal') log(`${req.method} ${req.url?.slice(0, 200)}: ${error.message}`);
      sendError(res, error);
    });
  };
}
