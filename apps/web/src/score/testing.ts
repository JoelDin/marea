/** Test helpers: a data client over the real fixtures, and workers that run in the same thread. */
import { createEngine } from '@marea/scoring';
import {
  type ErrorCode, type Freshness, type GroundTileId, type Meta, type Result, type SpotWithGround, type UtcMs,
  type WorkerRequest, type WorkerResponse, appError, encodeCoastTile, encodeForecastTile, encodeSeafloorTile, err,
  forecastTileBounds, gzipBytes, joinSpots, ok, zSpotsCoast, zSpotsConfig, zSpotsSeafloor,
} from '@marea/shared'; // prettier-ignore
import { nearestTidePort } from '@marea/tides';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  NOW,
  type SeaOptions,
  forecastTile,
  satelliteTile,
  tideSeries,
  world,
} from '../../../../packages/scoring/src/testWorld.ts';
import { type DataClient } from '../contracts.ts';
import { type MakeWorker, type WorkerLike } from './client.ts';

const read = (name: string): unknown => JSON.parse(readFileSync(resolve('data/v1', name), 'utf8'));
export const realSpots = (): readonly SpotWithGround[] =>
  joinSpots(
    zSpotsConfig.parse(read('spots.json')),
    zSpotsSeafloor.parse(read('spots-seafloor.json')),
    zSpotsCoast.parse(read('spots-coast.json')),
  );

export interface FakeData {
  readonly client: DataClient;
  /** Every request, as "kind id". */
  readonly asked: string[];
  /** Answers for some requests: an error, or a promise to wait for first. */
  readonly rules: Map<string, ErrorCode | Promise<void>>;
}
export async function fakeData(sea: SeaOptions = {}, fixedNow: UtcMs | null = NOW): Promise<FakeData> {
  const { coast, seafloor } = await world(sea, []);
  const asked: string[] = [];
  const rules: FakeData['rules'] = new Map();
  const freshness: Freshness = { level: 'fresh', fetchedAt: NOW, ageMs: 0, via: 'network' };
  const answer = async <T>(key: string, make: () => T | null | Promise<T | null>): Promise<Result<T>> => {
    asked.push(key);
    const rule = rules.get(key) ?? rules.get(key.split(' ')[0]!);
    if (typeof rule === 'string') return err(appError(rule));
    await rule;
    const value = await make();
    return value === null ? err(appError('notFound')) : ok(value);
  };
  const loaded = async <T>(key: string, make: () => T | Promise<T>) =>
    answer(key, async () => ({ value: await make(), freshness }));
  const unused = () => Promise.reject(new Error('not used here'));
  const yx = (id: string) => {
    const b = forecastTileBounds(id)!;
    return [b.south * 2, b.west * 2] as const;
  };
  const ground = (kind: 'seafloor' | 'coast', id: GroundTileId) =>
    answer(`${kind} ${id}`, async () => {
      const s = seafloor.get(id);
      const c = coast.get(id);
      if (!s || !c || s === 'absent' || c === 'absent') return null;
      return (await gzipBytes(kind === 'coast' ? encodeCoastTile(c) : encodeSeafloorTile(s))).buffer;
    });
  const client: DataClient = {
    meta: () => Promise.resolve(ok({ fixedNow } as Meta)),
    forecast: unused,
    forecastBytes: (id) =>
      loaded(
        `forecast ${id}`,
        async () => (await gzipBytes(encodeForecastTile(forecastTile(...yx(id), sea)))).buffer,
      ),
    groundBytes: ground,
    tides: (point) => loaded('tides', () => tideSeries(nearestTidePort(point)!.id)),
    warnings: () =>
      loaded('warnings', () => ({
        status: 'available', source: 'aemet', fetchedAt: NOW, warnings: [], origin: 'sample',
      })), // prettier-ignore
    satellite: (id) => loaded(`satellite ${id}`, () => satelliteTile(...yx(id))),
    spots: () => Promise.resolve(ok(realSpots())),
    gazetteer: unused,
    speciesRecords: unused,
    geocode: unused,
  };
  return { client, asked, rules };
}

export interface FakeWorkers {
  readonly make: MakeWorker;
  readonly sent: Record<'grid' | 'spots', WorkerRequest[]>;
  readonly made: (WorkerLike & { readonly name: 'grid' | 'spots' })[];
}
/** The real engine behind the interface of a Worker, transfers included. */
export function fakeWorkers(): FakeWorkers {
  const sent: FakeWorkers['sent'] = { grid: [], spots: [] };
  const made: FakeWorkers['made'] = [];
  const make: MakeWorker = (name) => {
    let alive = true;
    const engine = createEngine(
      (response: WorkerResponse, transfer) => {
        const data = structuredClone(response, { transfer });
        setTimeout(() => alive && worker.onmessage?.({ data } as MessageEvent<WorkerResponse>), 0);
      },
      () => new Promise((done) => setTimeout(done, 0)),
    );
    const worker: FakeWorkers['made'][number] = {
      name,
      onmessage: null,
      onerror: null,
      terminate: () => (alive = false),
      postMessage: (request, transfer) => {
        const copy = structuredClone(request, { transfer });
        sent[name].push(copy);
        setTimeout(() => alive && engine.handle(copy), 0);
      },
    };
    made.push(worker);
    return worker;
  };
  return { make, sent, made };
}
