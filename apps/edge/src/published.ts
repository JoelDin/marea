import { type Schema, type UtcMs, MINUTE, SECOND, parseWith, z, zUtcMs } from '@marea/shared';
import { type CacheKind, type Entry, CacheStore } from '../../server/src/cache/store.ts';

/**
 * What a browser may not ask for itself, because those services do not allow it. A scheduled job of GitHub asks
 * with the services of the server and publishes its copies next to the app, each with the time it was fetched.
 */
export const PUBLISHED_KINDS: readonly CacheKind[] = ['warnings', 'tides', 'satellite'];
export const isPublished = (kind: CacheKind): boolean => PUBLISHED_KINDS.includes(kind);
export const INDEX_NAME = 'index.json';

const zIndex = z.object({
  version: z.literal(1),
  copies: z.record(
    z.string(),
    z.object({ fetchedAt: zUtcMs, file: z.string().check(z.regex(/^[\w-]+\.json$/)) }),
  ),
});
export type PublishedIndex = z.infer<typeof zIndex>;
export const publishedId = (kind: CacheKind, key: string): string => `${kind}/${key}`;

/** The list is asked for again after this long: an app left open must notice new warnings. */
const LIST_FOR = 5 * MINUTE;
const AFTER_FAILURE = 30 * SECOND;
const TIMEOUT = 10 * SECOND;

/** Memory, and behind it the published copies. Their age goes with them, so an old one is never taken for new. */
export class PublishedStore extends CacheStore {
  readonly #base: string;
  readonly #fetch: (url: string, init: RequestInit) => Promise<Response>;
  readonly #now: () => UtcMs;
  #index: PublishedIndex | null = null;
  #askAgain = 0;
  #asking: Promise<void> | null = null;

  constructor(o: {
    /** Address of the folder, ending in a slash. */
    readonly base: string;
    readonly fetch: (url: string, init: RequestInit) => Promise<Response>;
    readonly now: () => UtcMs;
  }) {
    super({ dir: null });
    this.#base = o.base;
    this.#fetch = o.fetch;
    this.#now = o.now;
  }

  override async get(kind: CacheKind, key: string): Promise<Entry | null> {
    const kept = await super.get(kind, key);
    if (!isPublished(kind)) return kept;
    if (this.#now() >= this.#askAgain) await (this.#asking ??= this.#list());
    const copy = this.#index?.copies[publishedId(kind, key)];
    if (!copy || (kept && kept.fetchedAt >= copy.fetchedAt)) return kept;
    try {
      // The time in the address: a shared cache on the way must not send the previous copy as this one.
      const r = await this.#ask(`${copy.file}?t=${copy.fetchedAt}`, 'default');
      const entry: Entry = { fetchedAt: copy.fetchedAt, body: new Uint8Array(await r.arrayBuffer()) };
      await this.put(kind, key, entry);
      return entry;
    } catch {
      return kept;
    }
  }

  async #list(): Promise<void> {
    try {
      const r = parseWith(
        zIndex as Schema<PublishedIndex>,
        await (await this.#ask(INDEX_NAME, 'no-cache')).json(),
      );
      if (!r.ok) throw new Error('list of published copies');
      this.#index = r.value;
      this.#askAgain = this.#now() + LIST_FOR;
    } catch {
      // The last list stays. Its copies grow old, and the services say so.
      this.#askAgain = this.#now() + AFTER_FAILURE;
    } finally {
      this.#asking = null;
    }
  }
  async #ask(name: string, cache: RequestCache): Promise<Response> {
    const r = await this.#fetch(this.#base + name, { cache, signal: AbortSignal.timeout(TIMEOUT) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r;
  }
}
