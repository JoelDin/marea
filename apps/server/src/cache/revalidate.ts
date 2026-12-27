import { type CacheOutcome, type Schema, type UtcMs, DAY, MINUTE, SECOND, parseWith } from '@marea/shared';
import { ServiceError, toServiceError } from '../upstream/errors.ts';
import { type CacheKind, type CacheStore, type Entry, bytesJson } from './store.ts';

export interface CachedRequest {
  readonly kind: CacheKind;
  readonly key: string;
  /** Older than this: answer with the copy and refresh behind. */
  readonly soft: number;
  /** Older than this: wait for the source. */
  readonly hard: number;
  /** When the source fails, a copy past `hard` is still sent up to this age. Default 7 days. */
  readonly keep?: number;
  /** Returns the new bytes. Must throw when the answer is bad: a bad answer never replaces a good copy. */
  readonly load: (old: Entry | null, priority: Priority) => Promise<Uint8Array<ArrayBuffer>>;
  /** Shape of a JSON copy. One written by another version of the server counts as missing. */
  readonly schema?: Schema<unknown>;
  /** Called before a load that somebody waits for; may throw to refuse it (rate limit). */
  readonly beforeLoad?: (() => void) | undefined;
}
export type Priority = 'visible' | 'background';
export interface Cached extends Entry {
  readonly outcome: Extract<CacheOutcome, 'hit' | 'stale' | 'miss'>;
}

/** After a failure the same key is left alone for a while, longer each time. */
const REST_FIRST = 15 * SECOND;
const REST_MAX = 30 * MINUTE;
const MAX_FAILURES_KEPT = 5000;

/** Stale-while-revalidate with one load per key at a time. */
export class RevalidatingCache {
  readonly #store: CacheStore;
  readonly #now: () => UtcMs;
  readonly #stamp: () => UtcMs;
  readonly #log: (message: string) => void;
  readonly #loading = new Map<string, Promise<Entry>>();
  readonly #failed = new Map<string, { count: number; until: number; error: ServiceError }>();

  /** `stamp` differs from `now` only in the mock scenario that serves old copies. */
  constructor(store: CacheStore, now: () => UtcMs, log: (message: string) => void, stamp = now) {
    this.#store = store;
    this.#now = now;
    this.#stamp = stamp;
    this.#log = log;
  }

  async get(request: CachedRequest): Promise<Cached> {
    const { kind, key, soft, hard, keep = 7 * DAY } = request;
    const old = await this.peek(kind, key, request.schema);
    const since = old ? this.#now() - old.fetchedAt : Infinity;
    // Dated in the future: the clock was corrected backwards, and its real age is not known.
    const age = since < -5 * MINUTE ? soft + 1 : since;
    if (old && age <= soft) return { ...old, outcome: 'hit' };
    if (old && age <= hard) {
      if (!this.#resting(request)) this.#load(request, old, 'background').catch(() => undefined);
      return { ...old, outcome: 'stale' };
    }
    try {
      const resting = this.#resting(request);
      if (resting) throw resting;
      return { ...(await this.#load(request, old, 'visible')), outcome: 'miss' };
    } catch (e) {
      if (old && age <= Math.max(keep, hard)) return { ...old, outcome: 'stale' };
      throw e;
    }
  }

  /** The copy as it is, without asking anybody. */
  async peek(kind: CacheKind, key: string, schema?: Schema<unknown>): Promise<Entry | null> {
    const entry = await this.#store.get(kind, key);
    if (!entry || !schema) return entry;
    try {
      if (parseWith(schema, bytesJson(entry.body)).ok) return entry;
    } catch {
      // Not even JSON.
    }
    this.#log(`${kind}/${key}: saved in another format, ignored`);
    return null;
  }

  #resting({ kind, key }: CachedRequest): ServiceError | null {
    const f = this.#failed.get(`${kind}/${key}`);
    const left = f ? f.until - this.#now() : 0;
    return f && left > 0 ? new ServiceError(f.error.code, f.error.message, Math.ceil(left / SECOND)) : null;
  }

  #load(request: CachedRequest, old: Entry | null, priority: Priority): Promise<Entry> {
    const id = `${request.kind}/${request.key}`;
    const running = this.#loading.get(id);
    if (running) return running;
    if (priority === 'visible') request.beforeLoad?.();
    const work = (async () => {
      const fetchedAt = this.#stamp();
      try {
        const entry: Entry = { fetchedAt, body: await request.load(old, priority) };
        this.#failed.delete(id);
        await this.#store.put(request.kind, request.key, entry);
        return entry;
      } catch (e) {
        const error = toServiceError(e);
        // What somebody typed in the search does not belong in a log.
        this.#log(`${request.kind === 'geocode' ? 'geocode' : id}: ${error.code}: ${error.message}`);
        this.#rest(id, error);
        throw error;
      } finally {
        this.#loading.delete(id);
      }
    })();
    this.#loading.set(id, work);
    return work;
  }

  #rest(id: string, error: ServiceError): void {
    const count = (this.#failed.get(id)?.count ?? 0) + 1;
    const wait = Math.max(
      (error.retryAfter ?? 0) * SECOND,
      Math.min(REST_MAX, REST_FIRST * 2 ** (count - 1)),
    );
    this.#failed.delete(id);
    this.#failed.set(id, { count, until: this.#now() + wait, error });
    if (this.#failed.size > MAX_FAILURES_KEPT) this.#failed.delete(this.#failed.keys().next().value!);
  }
}
