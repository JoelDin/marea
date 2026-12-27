/**
 * What the page has loaded for the workers and what each worker holds. The page keeps the compressed tiles (a few
 * tens of kilobytes each), so the second worker does not cause a second request.
 */
import {
  type AppError, type Freshness, type GroundTileId, type Result, type TideSeries, type UtcMs, type WorkerData, type WorkerRequest,
  HOUR, appError, err, ok,
} from '@marea/shared'; // prettier-ignore
import { type DataClient } from '../contracts.ts';
import { type Need, needKey } from './needs.ts';

type Payload =
  | { readonly kind: 'bytes'; readonly bytes: ArrayBuffer }
  /** Asked for, and there is no such tile: nobody should wait for it or ask again. */
  | { readonly kind: 'absent' }
  | { readonly kind: 'data'; readonly data: WorkerData };

interface Entry {
  readonly need: Need;
  payload: Payload | null;
  freshness: Freshness | null;
  /** Grows with each new payload; a worker holding an older one gets the new one. */
  version: number;
  error: AppError | null;
  /** App clock when it was last loaded. */
  loadedAt: UtcMs | null;
  /** `performance.now()` of the last failure: retries go by real time even when the app clock is fixed. */
  failedAt: number;
  loading: Promise<void> | null;
}
/** When to ask the data client again for something already here. It decides whether that means the network. */
const ASK_AGAIN_MS: Record<Need['kind'], number> = {
  forecast: HOUR / 2,
  satellite: 6 * HOUR,
  tides: 24 * HOUR,
  warnings: HOUR / 6,
  seafloor: Infinity,
  coast: Infinity,
};
export const RETRY_MS = 60_000;
/** Failures before this moment no longer wait. */
let forgiven = -Infinity;
/** Somebody pressed "Reintentar", or the connection came back: ask at once instead of after `RETRY_MS`. */
export const retryNow = (): void => {
  forgiven = performance.now();
};
/** Compressed tiles kept by the page. */
const MAX_KEPT = 160;

export class DataStore {
  readonly #client: DataClient;
  readonly #entries = new Map<string, Entry>();
  constructor(client: DataClient) {
    this.#client = client;
  }

  get(need: Pick<Need, 'kind' | 'id'>): Entry | undefined {
    return this.#entries.get(needKey(need));
  }
  tides(id: string): TideSeries | null {
    const p = this.get({ kind: 'tides', id })?.payload;
    return p?.kind === 'data' && p.data.kind === 'tides' ? p.data.series : null;
  }

  /** Never rejects. An old copy stays in use while, and if, the new one fails. */
  load(need: Need, now: UtcMs): Promise<void> {
    const key = needKey(need);
    let e = this.#entries.get(key);
    if (e)
      this.#entries.delete(key); // to the end: least recently used first
    else {
      e = {
        need, payload: null, freshness: null, version: 0, error: null, loadedAt: null, failedAt: -Infinity, loading: null,
      }; // prettier-ignore
    }
    this.#entries.set(key, e);
    if (e.loading) return e.loading;
    const old = e.loadedAt === null || now - e.loadedAt >= ASK_AGAIN_MS[need.kind];
    const waiting = e.failedAt >= forgiven && performance.now() - e.failedAt < RETRY_MS;
    if (!old || waiting) return Promise.resolve();
    const entry = e;
    entry.loading = this.#fetch(need)
      .catch(() => err(appError('internal')))
      .then((r) => {
        entry.loading = null;
        if (r.ok) {
          entry.payload = r.value.payload;
          entry.freshness = r.value.freshness;
          entry.version++;
          entry.error = null;
          entry.loadedAt = now;
          // Warnings nobody could check are shown as such, and asked again soon like any failure.
          if (r.value.unchecked) {
            entry.loadedAt = null;
            entry.failedAt = performance.now();
          }
        } else if ((r.error.code === 'notFound' || r.error.code === 'outsideCoverage') && need.kind !== 'warnings') {
          entry.payload = { kind: 'absent' };
          entry.version++;
          entry.error = null;
          entry.loadedAt = now;
        } else {
          entry.error = r.error;
          entry.failedAt = performance.now();
        }
        this.#trim();
      }); // prettier-ignore
    return entry.loading;
  }
  /** The worker could not read it. */
  reject(kind: Need['kind'], id: string): void {
    const e = this.#entries.get(`${kind} ${id}`);
    if (!e) return;
    e.payload = null;
    e.loadedAt = null;
    e.error = appError('upstreamInvalid');
    e.failedAt = performance.now();
  }

  async #fetch(
    need: Need,
  ): Promise<
    Result<{ readonly payload: Payload; readonly freshness: Freshness | null; readonly unchecked?: boolean }>
  > {
    switch (need.kind) {
      case 'forecast': {
        const r = await this.#client.forecastBytes(need.id);
        return r.ok
          ? ok({ payload: { kind: 'bytes', bytes: r.value.value }, freshness: r.value.freshness })
          : r;
      }
      case 'seafloor':
      case 'coast': {
        const r = await this.#client.groundBytes(need.kind, need.id);
        return r.ok ? ok({ payload: { kind: 'bytes', bytes: r.value }, freshness: null }) : r;
      }
      case 'satellite': {
        const r = await this.#client.satellite(need.id);
        return r.ok ? found({ kind: 'satellite', tile: r.value.value }, r.value.freshness) : r;
      }
      case 'tides': {
        const r = await this.#client.tides(need.at);
        return r.ok ? found({ kind: 'tides', series: r.value.value }, r.value.freshness) : r;
      }
      case 'warnings': {
        const r = await this.#client.warnings();
        if (!r.ok) return r;
        const { value: report, freshness } = r.value;
        const payload = { kind: 'data', data: { kind: 'warnings', report } } as const;
        return ok({ payload, freshness, unchecked: report.status === 'unavailable' });
      }
    }
  }
  #trim(): void {
    let extra = this.#entries.size - MAX_KEPT;
    for (const [key, e] of this.#entries) {
      if (extra <= 0) break;
      if (e.loading) continue;
      this.#entries.delete(key);
      extra--;
    }
  }
}
const found = (data: WorkerData, freshness: Freshness) =>
  ok({ payload: { kind: 'data', data } as const, freshness });

/** Unpacked tiles a worker may hold beyond those in use. */
const LIMITS: Record<'grid' | 'spots', Partial<Record<Need['kind'], number>>> = {
  grid: { forecast: 9, satellite: 9, seafloor: 24, coast: 24 },
  spots: { forecast: 30, satellite: 30, seafloor: 8, coast: 8 },
};

/** The tiles inside one worker. */
export class Holdings {
  readonly #post: (request: WorkerRequest, transfer: ArrayBuffer[]) => void;
  readonly #limits: Partial<Record<Need['kind'], number>>;
  /** Least recently used first. */
  readonly #held = new Map<string, { readonly need: Need; entry: Entry; version: number }>();
  readonly #pins = new Map<string, number>();

  constructor(side: 'grid' | 'spots', post: (request: WorkerRequest, transfer: ArrayBuffer[]) => void) {
    this.#post = post;
    this.#limits = LIMITS[side];
  }
  /** After the worker was replaced. */
  clear(): void {
    this.#held.clear();
  }
  forget(kind: Need['kind'], id: string): void {
    this.#held.delete(`${kind} ${id}`);
  }
  /** What a running job uses is never dropped under it. Returns the release. */
  pin(needs: readonly Need[]): () => void {
    const keys = needs.map(needKey);
    for (const k of keys) this.#pins.set(k, (this.#pins.get(k) ?? 0) + 1);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      for (const k of keys) {
        const n = this.#pins.get(k)! - 1;
        if (n) this.#pins.set(k, n);
        else this.#pins.delete(k);
      }
    };
  }
  /** Sends what the worker does not have yet, or has in an older version. Returns how many were sent. */
  send(needs: readonly Need[], store: DataStore): number {
    let sent = 0;
    for (const need of needs) {
      const entry = store.get(need);
      if (!entry?.payload) continue;
      const key = needKey(need);
      const held = this.#held.get(key);
      this.#held.delete(key);
      this.#held.set(key, { need, entry, version: entry.version });
      if (held?.entry === entry && held.version === entry.version) continue;
      if (this.#sendOne(need, entry.payload)) sent++;
    }
    this.#trim();
    return sent;
  }
  #sendOne(need: Need, payload: Payload): boolean {
    if (payload.kind === 'data') {
      this.#post({ type: 'data', data: payload.data }, []);
      return true;
    }
    if (need.kind !== 'forecast' && need.kind !== 'seafloor' && need.kind !== 'coast') return false;
    // A copy, because the bytes belong to the page's cache. No bytes = there is no such tile.
    const bytes = payload.kind === 'bytes' ? payload.bytes.slice(0) : new ArrayBuffer(0);
    const data: WorkerData =
      need.kind === 'forecast'
        ? { kind: 'forecast', id: need.id, bytes }
        : { kind: need.kind, id: need.id as GroundTileId, bytes };
    this.#post({ type: 'data', data }, [bytes]);
    return true;
  } // prettier-ignore
  #trim(): void {
    for (const [kind, limit] of Object.entries(this.#limits)) {
      const mine = [...this.#held].filter(([, h]) => h.need.kind === kind);
      const spare = mine.slice(0, Math.max(0, mine.length - limit)).filter(([k]) => !this.#pins.has(k));
      if (spare.length === 0) continue;
      for (const [k] of spare) this.#held.delete(k);
      this.#post({ type: 'dropData', kind: kind as Need['kind'], ids: spare.map(([, h]) => h.need.id) }, []);
    }
  }
}
