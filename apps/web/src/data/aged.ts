import { type Freshness, type Result, type UtcMs, SECOND, appError, err, ok, utcMs } from '@marea/shared';
import { type Loaded } from '../contracts.ts';
import { readCopy, saveCopy } from '../offline/copies.ts';
import { type CopyStore } from '../offline/db.ts';
import { type Answer, ABORTED, Shared } from './request.ts';

/** With a usable copy in hand, how long the network may take before the copy is shown. */
export const COPY_AFTER_MS = 4 * SECOND;
/** With a usable copy in hand, how long to leave the server alone after asking it. */
const REST_MS = 30 * SECOND;
const HELD = 40;

/** How one kind of data is read, dated and saved. */
export interface Spec<T> {
  readonly store: CopyStore;
  readonly key: string;
  /** Asks the server. */
  readonly load: (signal: AbortSignal) => Promise<Result<{ readonly value: T; readonly answer: Answer }>>;
  /** Checks a saved value: an old version of the app may have written it. null = not usable. */
  readonly revive: (saved: unknown) => Promise<T | null> | T | null;
  /** What goes into the database. */
  readonly pack: (value: T) => unknown;
  /** Date of the oldest part. */
  readonly fetchedAt: (value: T) => UtcMs;
  /** Level and age of the worst part, with every date moved back by `late` ms. */
  readonly freshness: (value: T, now: UtcMs, late: number, via: Freshness['via']) => Freshness;
  /** True when the answer must not take the place of a copy that is still usable. */
  readonly poorer?: (fresh: T, saved: T) => boolean;
  /** False when a copy, however recent, no longer covers what the screen needs. */
  readonly covers?: (value: T, now: UtcMs) => boolean;
}

interface Held<T> {
  readonly value: T;
  /** By how much the device clock makes this copy look newer than it is. */
  readonly late: number;
}

export interface AgedOptions {
  readonly now: () => UtcMs;
  readonly online: () => boolean;
  readonly sleep: (ms: number) => Promise<void>;
}

/** Fresh copy: no network. Old copy: the network gets a few seconds. No copy: wait. No network: any copy. */
export class AgedLoader {
  readonly #o: AgedOptions;
  readonly #shared = new Shared();
  readonly #held = new Map<string, Held<unknown>>();
  readonly #askedAt = new Map<string, number>();
  constructor(options: AgedOptions) {
    this.#o = options;
  }

  async load<T>(spec: Spec<T>, signal?: AbortSignal): Promise<Result<Loaded<T>>> {
    if (signal?.aborted) return ABORTED;
    const id = `${spec.store}/${spec.key}`;
    const copy = await this.#copy(spec, id);
    if (signal?.aborted) return ABORTED;
    const shown = () => {
      const now = this.#o.now();
      return copy && { value: copy.value, freshness: spec.freshness(copy.value, now, copy.late, 'device') };
    };
    const old = shown();
    const usable = old !== null && old.freshness.level !== 'expired';
    const enough = old !== null && (spec.covers?.(old.value, this.#o.now()) ?? true);
    if (old && enough && old.freshness.level === 'fresh') return ok(old);
    if (!this.#o.online()) return old ? ok(old) : err(appError('offline'));
    const asked = this.#askedAt.get(id);
    if (old && usable && asked !== undefined && performance.now() - asked < REST_MS) return ok(old);

    const network = this.#shared.run(id, usable ? undefined : signal, (stop) =>
      this.#fetch(spec, id, copy, stop),
    );
    if (!old || !usable) {
      const r = await network;
      // An expired copy is history, but history with its date is more than an error.
      if (!r.ok && old && !signal?.aborted) return ok(shown()!);
      return r;
    }
    const waited = this.#o.sleep(COPY_AFTER_MS).then(() => null);
    let stop = (): void => undefined;
    const stopped = new Promise<null>((done) => {
      stop = () => done(null);
      signal?.addEventListener('abort', stop, { once: true });
    });
    const r = await Promise.race([network, waited, stopped]);
    signal?.removeEventListener('abort', stop);
    if (signal?.aborted) return ABORTED;
    return r?.ok ? r : ok(shown()!);
  }

  async #fetch<T>(
    spec: Spec<T>,
    id: string,
    copy: Held<T> | null,
    signal: AbortSignal,
  ): Promise<Result<Loaded<T>>> {
    const r = await spec.load(signal);
    if (signal.aborted) return ABORTED;
    this.#askedAt.set(id, performance.now());
    if (!r.ok) return r;
    const { value, answer } = r.value;
    const now = this.#o.now();
    // A wrong clock on the device must not make old data look new: the server's own age is the least it can be.
    const late = answer.ageMs === null ? 0 : Math.max(0, spec.fetchedAt(value) - (now - answer.ageMs));
    if (copy && spec.poorer?.(value, copy.value)) {
      const freshness = spec.freshness(copy.value, now, copy.late, 'device');
      if (freshness.level !== 'expired') return ok({ value: copy.value, freshness });
    }
    this.#hold(id, { value, late });
    // Not waited for: a full or blocked disk must not delay or spoil the answer.
    void saveCopy(spec.store, spec.key, utcMs(spec.fetchedAt(value) - late), spec.pack(value));
    return ok({
      value,
      freshness: spec.freshness(value, now, late, answer.saved ? 'serverCache' : 'network'),
    });
  }

  async #copy<T>(spec: Spec<T>, id: string): Promise<Held<T> | null> {
    const held = this.#held.get(id);
    // The key fixes the type.
    if (held) return held as Held<T>;
    const saved = await readCopy(spec.store, spec.key);
    if (!saved.ok || !saved.value) return null;
    const value = await spec.revive(saved.value.value);
    if (value === null) return null;
    const copy = { value, late: Math.max(0, spec.fetchedAt(value) - saved.value.fetchedAt) };
    // The network may have been faster.
    if (!this.#held.has(id)) this.#hold(id, copy);
    return this.#held.get(id) as Held<T>;
  }
  /** Last copy without asking anybody. */
  async peek<T>(spec: Spec<T>): Promise<T | null> {
    return (await this.#copy(spec, `${spec.store}/${spec.key}`))?.value ?? null;
  }

  #hold(id: string, copy: Held<unknown>): void {
    this.#held.delete(id);
    this.#held.set(id, copy);
    if (this.#held.size > HELD) this.#held.delete(this.#held.keys().next().value!);
  }
}
