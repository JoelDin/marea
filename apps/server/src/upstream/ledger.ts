import { type UtcMs, z, type Schema, parseWith } from '@marea/shared';
import { type CacheStore, bytesJson, jsonBytes } from '../cache/store.ts';

const zSaved = z.object({ day: z.string(), used: z.record(z.string(), z.number()) });
type Saved = z.infer<typeof zSaved>;
const KEY = 'ledger';

/** Calls made today (UTC) per name. Written to disk so that a restart does not reset the count. */
export class Ledger {
  readonly #store: CacheStore;
  readonly #now: () => UtcMs;
  #state: Saved;
  #writing: Promise<void> | null = null;
  #dirty = false;

  private constructor(store: CacheStore, now: () => UtcMs, state: Saved) {
    this.#store = store;
    this.#now = now;
    this.#state = state;
  }
  static async open(store: CacheStore, now: () => UtcMs): Promise<Ledger> {
    const saved = await store.get('system', KEY);
    let state: Saved = { day: '', used: {} };
    if (saved) {
      const r = parseWith(zSaved as Schema<Saved>, bytesJson(saved.body));
      if (r.ok) state = r.value;
    }
    return new Ledger(store, now, state);
  }

  #today(): Saved {
    const day = new Date(this.#now()).toISOString().slice(0, 10);
    if (this.#state.day !== day) this.#state = { day, used: {} };
    return this.#state;
  }
  used = (name: string): number => this.#today().used[name] ?? 0;

  /** Counts the calls and answers true, or answers false and counts nothing when any ceiling would be passed. */
  spend(costs: readonly { readonly name: string; readonly cost: number; readonly limit: number }[]): boolean {
    const { used } = this.#today();
    if (costs.some((c) => (used[c.name] ?? 0) + c.cost > c.limit)) return false;
    for (const c of costs) used[c.name] = (used[c.name] ?? 0) + c.cost;
    this.#save();
    return true;
  }

  #save(): void {
    this.#dirty = true;
    this.#writing ??= (async () => {
      while (this.#dirty) {
        this.#dirty = false;
        await this.#store.put('system', KEY, { fetchedAt: this.#now(), body: jsonBytes(this.#state) });
      }
      this.#writing = null;
    })();
  }
  /** Resolves when everything counted is on disk. */
  settled = async (): Promise<void> => {
    await this.#writing;
  };
}
