import { type IncomingMessage, type Server, createServer } from 'node:http';
import { join, resolve } from 'node:path';
import { type UtcMs, utcMs } from '@marea/shared';
import { type Backend, createBackend } from './backend.ts';
import { type ServerConfig } from './config.ts';
import { createApp } from './http/app.ts';
import { sampleBasemap } from './http/basemap.ts';
import { RateLimiter } from './http/rateLimit.ts';
import { ServiceError } from './upstream/errors.ts';
import { type FetchLike } from './upstream/http.ts';
import {
  type Scenario,
  MockProviders,
  SAMPLE_NOW,
  SCENARIO_HEADER,
  SLOW_MS,
  STALE_AGE,
  isScenario,
} from './upstream/mock.ts';
import packageJson from '../package.json' with { type: 'json' };

const ROOT = resolve(import.meta.dirname, '../../..');

export interface ServerOptions {
  readonly config: ServerConfig;
  readonly dataDir?: string;
  readonly webDir?: string;
  readonly fixturesDir?: string;
  readonly log?: (message: string) => void;
  /** Tests of the live mode replace the internet and the clock. */
  readonly fetch?: FetchLike;
  readonly now?: () => UtcMs;
  readonly sleep?: (ms: number) => Promise<void>;
  /** Tells which providers were asked in demo and mock modes. */
  readonly onProviders?: (scenario: Scenario, providers: MockProviders) => void;
}

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Builds the server without listening. */
export function createMareaServer(o: ServerOptions): Server {
  const { config } = o;
  const mode = config.MAREA_MODE;
  const log = o.log ?? ((message: string) => console.warn(message));
  const dataDir = o.dataDir ?? join(ROOT, 'data');
  const fixturesDir = o.fixturesDir ?? join(ROOT, 'fixtures');

  const live = (): Promise<Backend> =>
    createBackend({
      dataDir,
      cacheDir: resolve(config.MAREA_CACHE_DIR),
      dailyBudget: config.OPEN_METEO_DAILY_BUDGET,
      origin: 'live',
      fetch: o.fetch ?? ((url, init) => fetch(url, init)),
      now: o.now ?? (() => utcMs(Date.now())),
      log,
      ...(o.sleep ? { sleep: o.sleep } : {}),
    });
  const sample = (scenario: Scenario): Promise<Backend> => {
    const stamp = () => (scenario === 'staleDay' ? utcMs(SAMPLE_NOW - STALE_AGE) : SAMPLE_NOW);
    const providers = new MockProviders(fixturesDir, scenario, stamp);
    o.onProviders?.(scenario, providers);
    return createBackend({
      dataDir,
      cacheDir: null,
      dailyBudget: scenario === 'budget' ? 0 : config.OPEN_METEO_DAILY_BUDGET,
      origin: 'sample',
      fetch: providers.fetch,
      now: () => SAMPLE_NOW,
      stamp,
      log: (message) => log(`[${scenario}] ${message}`),
      sleep: () => Promise.resolve(),
      unlimited: true,
    });
  };

  const backends = new Map<string, Promise<Backend>>();
  const once = (name: string, make: () => Promise<Backend>): Promise<Backend> => {
    let b = backends.get(name);
    if (!b) backends.set(name, (b = make()));
    return b;
  };
  const backend = async (req: IncomingMessage): Promise<Backend> => {
    if (mode === 'live') return once('live', live);
    if (mode === 'demo') return once('normal', () => sample('normal'));
    const asked = req.headers[SCENARIO_HEADER] ?? 'normal';
    if (typeof asked !== 'string' || !isScenario(asked)) {
      throw new ServiceError('badRequest', `unknown scenario ${String(asked).slice(0, 40)}`);
    }
    if (asked === 'slow') await wait(SLOW_MS);
    return once(asked, () => sample(asked));
  };

  return createServer(
    { requestTimeout: 30_000, headersTimeout: 15_000 },
    createApp({
      mode,
      version: packageJson.version,
      backend,
      dataDir,
      webDir: o.webDir ?? join(ROOT, 'apps/web/dist'),
      basemap: mode === 'mock' ? sampleBasemap(fixturesDir) : null,
      sampleNow: mode === 'live' ? null : SAMPLE_NOW,
      trustedProxies: config.TRUSTED_PROXIES,
      rateLimiter: mode === 'mock' ? null : new RateLimiter(),
      log,
    }),
  );
}
