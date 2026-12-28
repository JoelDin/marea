import { mslAboveLatAt } from '@marea/bathymetry';
import { type UtcMs } from '@marea/shared';
import { type Backend } from '../../server/src/backend.ts';
import { RevalidatingCache } from '../../server/src/cache/revalidate.ts';
import { type CacheStore } from '../../server/src/cache/store.ts';
import { ForecastService } from '../../server/src/services/forecast.ts';
import { GeocodeService } from '../../server/src/services/geocode.ts';
import { GroundService } from '../../server/src/services/ground.ts';
import { Land } from '../../server/src/services/land.ts';
import { Nodes } from '../../server/src/services/nodes.ts';
import { SatelliteService } from '../../server/src/services/satellite.ts';
import { TileFiles } from '../../server/src/services/tileFiles.ts';
import { TideService } from '../../server/src/services/tides.ts';
import { WarningsService } from '../../server/src/services/warnings.ts';
import { type FetchLike, Upstream } from '../../server/src/upstream/http.ts';
import { Ledger } from '../../server/src/upstream/ledger.ts';
import { type GateOptions, type OpenMeteoGate, OpenMeteo } from '../../server/src/upstream/openMeteo.ts';

export interface ServicesOptions {
  /** Where copies are kept: the one thing that differs from the server. */
  readonly store: CacheStore;
  readonly dataDir: string;
  readonly gate: (parts: Pick<GateOptions, 'ledger' | 'now' | 'sleep'>) => OpenMeteoGate;
  readonly fetch: FetchLike;
  readonly now: () => UtcMs;
  readonly log: (message: string) => void;
}
export type Services = Omit<Backend, 'budgetExhausted'> & {
  readonly nodes: Nodes;
  readonly budgetExhausted: () => boolean;
};

/** The services of the server around another store. Same parts as `createBackend` in apps/server. */
export async function createServices(o: ServicesOptions): Promise<Services> {
  const { store, now, log } = o;
  const origin = 'live';
  const sleep = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));
  const cache = new RevalidatingCache(store, now, log);
  const ledger = await Ledger.open(store, now);
  const upstream = new Upstream({ fetch: o.fetch, now, ledger, log, sleep });
  const gate = o.gate({ ledger, now, sleep });
  const openMeteo = new OpenMeteo(upstream, gate);
  const files = new TileFiles(o.dataDir);
  const nodes = new Nodes(o.dataDir, log);
  const mslAboveLat: ConstructorParameters<typeof TideService>[0]['mslAboveLat'] = (point) =>
    Promise.resolve(mslAboveLatAt(point));
  return {
    forecast: new ForecastService({ cache, openMeteo, nodes, land: new Land(files, log), now, log, origin }),
    tides: new TideService({ cache, upstream, openMeteo, now, origin, mslAboveLat, log }),
    warnings: new WarningsService({ cache, upstream, now, origin, log }),
    satellite: new SatelliteService({ cache, upstream, nodes, now, origin, log }),
    geocode: new GeocodeService(cache, upstream, log),
    ground: new GroundService({ cache, upstream, files, now, canBuild: true }),
    ledger,
    nodes,
    budgetExhausted: () => gate.exhausted,
    now,
  };
}
