import { type UtcMs } from '@marea/shared';
import { mslAboveLatAt } from '@marea/bathymetry';
import { RevalidatingCache } from './cache/revalidate.ts';
import { CacheStore } from './cache/store.ts';
import { ForecastService } from './services/forecast.ts';
import { GeocodeService } from './services/geocode.ts';
import { GroundService } from './services/ground.ts';
import { Land } from './services/land.ts';
import { Nodes } from './services/nodes.ts';
import { SatelliteService } from './services/satellite.ts';
import { TileFiles } from './services/tileFiles.ts';
import { TideService } from './services/tides.ts';
import { WarningsService } from './services/warnings.ts';
import { type FetchLike, Upstream } from './upstream/http.ts';
import { Ledger } from './upstream/ledger.ts';
import { OpenMeteo, OpenMeteoGate } from './upstream/openMeteo.ts';

export interface BackendOptions {
  readonly dataDir: string;
  /** null = memory only. */
  readonly cacheDir: string | null;
  readonly dailyBudget: number;
  readonly origin: 'live' | 'sample';
  readonly fetch: FetchLike;
  readonly now: () => UtcMs;
  /** Time written on new copies. Differs from `now` only in the scenario with old copies. */
  readonly stamp?: () => UtcMs;
  readonly log: (message: string) => void;
  readonly sleep?: (ms: number) => Promise<void>;
  /** No queue per minute and hour: the frozen clock of the samples would never let it move on. */
  readonly unlimited?: boolean;
  readonly timeoutMs?: number;
}

/** Everything with memory: cache, circuit breakers, ledger and services. Mock mode builds one per scenario. */
export interface Backend {
  readonly forecast: ForecastService;
  readonly tides: TideService;
  readonly warnings: WarningsService;
  readonly satellite: SatelliteService;
  readonly geocode: GeocodeService;
  readonly ground: GroundService;
  readonly ledger: Ledger;
  readonly budgetExhausted: () => boolean;
  readonly now: () => UtcMs;
}

export async function createBackend(o: BackendOptions): Promise<Backend> {
  const { now, log, origin } = o;
  const store = new CacheStore({ dir: o.cacheDir, log });
  const cache = new RevalidatingCache(store, now, log, o.stamp);
  const ledger = await Ledger.open(store, now);
  const sleep = o.sleep ?? ((ms: number) => new Promise<void>((done) => setTimeout(done, ms)));
  const upstream = new Upstream({
    fetch: o.fetch,
    now,
    ledger,
    log,
    sleep,
    ...(o.timeoutMs === undefined ? {} : { timeoutMs: o.timeoutMs }),
  });
  const gate = new OpenMeteoGate({
    ledger,
    dailyBudget: o.dailyBudget,
    now,
    sleep,
    ...(o.unlimited ? { perMinute: Infinity, perHour: Infinity } : {}),
  });
  const openMeteo = new OpenMeteo(upstream, gate);
  const files = new TileFiles(o.dataDir);
  const nodes = new Nodes(o.dataDir, log);
  // Copies are dated with `stamp`, and so is everything computed from "now" while loading them.
  const loadTime = o.stamp ?? now;
  return {
    forecast: new ForecastService({
      cache,
      openMeteo,
      nodes,
      land: new Land(files, log),
      now: loadTime,
      log,
      origin,
    }),
    tides: new TideService({
      cache,
      upstream,
      openMeteo,
      now,
      origin,
      mslAboveLat: (point) => Promise.resolve(mslAboveLatAt(point)),
      log,
    }),
    warnings: new WarningsService({ cache, upstream, now, origin, log }),
    satellite: new SatelliteService({ cache, upstream, nodes, now: loadTime, origin, log }),
    geocode: new GeocodeService(cache, upstream, log),
    ground: new GroundService({ cache, upstream, files, now, canBuild: origin === 'live' }),
    ledger,
    budgetExhausted: () => gate.exhausted,
    now,
  };
}
