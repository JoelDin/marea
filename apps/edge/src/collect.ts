import { tidePorts } from '@marea/config';
import { type UtcMs, DAY, GALICIA_BOUNDS, MINUTE, SECOND, forecastTilesFor, utcMs } from '@marea/shared';
import { type CacheKind, type Entry, CacheStore } from '../../server/src/cache/store.ts';
import { type FetchLike } from '../../server/src/upstream/http.ts';
import { OpenMeteoGate } from '../../server/src/upstream/openMeteo.ts';
import { type PublishedIndex, isPublished, publishedId } from './published.ts';
import { createServices } from './services.ts';

/** A source that hangs must not hold back the warnings. */
const LONGEST = 6 * MINUTE;
/** First days of the periods of 31 asked for: the past month measures the model, and the rest is margin. */
const TIDE_STARTS = [-34, -3, 28, 59];
/** Requests to one source at a time. */
const LANES = 3;
const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Notes every copy that the services read or save. */
class NotingStore extends CacheStore {
  readonly noted = new Map<string, Entry>();
  #note(kind: CacheKind, key: string, entry: Entry | null): void {
    if (entry && isPublished(kind)) this.noted.set(publishedId(kind, key), entry);
  }
  override async get(kind: CacheKind, key: string): Promise<Entry | null> {
    const entry = await super.get(kind, key);
    this.#note(kind, key, entry);
    return entry;
  }
  override async put(kind: CacheKind, key: string, entry: Entry): Promise<void> {
    this.#note(kind, key, entry);
    await super.put(kind, key, entry);
  }
}

/** An old copy is answered at once and renewed behind: ask until the new one is there. */
async function renewed(ask: () => Promise<{ readonly outcome: string }>): Promise<void> {
  for (let i = 0; i < 8; i++) {
    if ((await ask()).outcome !== 'stale') return;
    await pause(5 * SECOND);
  }
}

export interface CollectOptions {
  /** Copies of the last time, which stand in for a source that fails. null = none. */
  readonly cacheDir: string | null;
  readonly dataDir: string;
  readonly fetch: FetchLike;
  readonly now: () => UtcMs;
  readonly log: (message: string) => void;
}
export interface Collected {
  readonly index: PublishedIndex;
  /** By name of file. */
  readonly files: ReadonlyMap<string, Uint8Array<ArrayBuffer>>;
}

/** Warnings, tide tables and satellite data of Galicia, as files to publish next to the app. */
export async function collectCopies(o: CollectOptions): Promise<Collected> {
  const { now, log } = o;
  const store = new NotingStore({ dir: o.cacheDir, log });
  const services = await createServices({
    store,
    dataDir: o.dataDir,
    gate: (parts) => new OpenMeteoGate({ ...parts, dailyBudget: 1000 }),
    fetch: o.fetch,
    now,
    log,
  });
  const today = Math.floor(now() / DAY) * DAY;
  /** One failure costs only its own copy. */
  const inLanes = async (jobs: readonly (() => Promise<unknown>)[]): Promise<void> => {
    let next = 0;
    const lane = async () => {
      for (let job = jobs[next++]; job; job = jobs[next++])
        await job().catch((e: unknown) => log(`publish: ${String(e)}`));
    };
    await Promise.all(Array.from({ length: LANES }, lane));
  };
  await Promise.race([
    Promise.all([
      inLanes([() => renewed(() => services.warnings.report())]),
      inLanes(
        tidePorts().map((port) => async () => {
          for (const start of TIDE_STARTS)
            // The table of the last months may not be out yet.
            await services.tides
              .port(port, utcMs(today + start * DAY), 31)
              .catch((e: unknown) => log(`publish: tides ${port.id}, day ${start}: ${String(e)}`));
        }),
      ),
      inLanes(forecastTilesFor(GALICIA_BOUNDS).map((id) => () => renewed(() => services.satellite.tile(id)))),
    ]),
    pause(LONGEST),
  ]);
  await services.ledger.settled();

  const files = new Map<string, Uint8Array<ArrayBuffer>>();
  const copies: PublishedIndex['copies'] = {};
  for (const [id, entry] of store.noted) {
    const file = `${id.replace(/[^\w-]/g, '_')}.json`;
    files.set(file, entry.body);
    copies[id] = { fetchedAt: entry.fetchedAt, file };
  }
  return { index: { version: 1, copies }, files };
}
