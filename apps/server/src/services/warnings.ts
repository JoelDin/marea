import {
  type OfficialWarning,
  type Schema,
  type UtcMs,
  type WarningsReport,
  AGE_LIMITS,
  parseOrThrow,
  z,
  zWarning,
} from '@marea/shared';
import { type Cached, type RevalidatingCache } from '../cache/revalidate.ts';
import { type Entry, bytesJson, jsonBytes } from '../cache/store.ts';
import { withDeadline } from '../upstream/errors.ts';
import { type Upstream } from '../upstream/http.ts';
import { AEMET_PAGE, fetchAemet, fetchMeteoalarm } from '../upstream/warningSources.ts';

const zSaved = z.object({ source: z.enum(['aemet', 'meteoalarm']), warnings: z.array(zWarning) });
type Saved = z.infer<typeof zSaved>;
const KEY = 'galicia';
/** The page cannot wait for two slow services before it says "unavailable". */
const DEADLINE_MS = 12_000;

const read = (e: Entry): Saved => parseOrThrow(zSaved as Schema<Saved>, bytesJson(e.body), 'saved warnings');

export interface WarningsOptions {
  readonly cache: RevalidatingCache;
  readonly upstream: Upstream;
  readonly now: () => UtcMs;
  readonly origin: 'live' | 'sample';
  readonly log: (message: string) => void;
}
export interface WarningsAnswer {
  readonly report: WarningsReport;
  readonly outcome: Cached['outcome'];
}

export class WarningsService {
  readonly #o: WarningsOptions;
  constructor(options: WarningsOptions) {
    this.#o = options;
  }

  /** Always answers. Not being able to read the warnings is an answer too, and it is never "none". */
  async report(): Promise<WarningsAnswer> {
    const { cache, now, origin, log } = this.#o;
    let got: Cached | null;
    try {
      got = await withDeadline(
        cache.get({
          kind: 'warnings',
          key: KEY,
          schema: zSaved,
          ...AGE_LIMITS.warnings,
          keep: Infinity,
          load: (old) => this.#load(old),
        }),
        DEADLINE_MS,
      );
    } catch (e) {
      log(`warnings: ${String(e)}`);
      const old = await cache.peek('warnings', KEY, zSaved);
      got = old ? { ...old, outcome: 'stale' } : null;
    }
    const saved = got ? read(got) : null;
    const live = saved?.warnings.filter((w) => w.expires > now()) ?? [];
    if (got && saved && now() - got.fetchedAt <= AGE_LIMITS.warnings.hard) {
      return {
        report: {
          status: 'available',
          source: saved.source,
          fetchedAt: got.fetchedAt,
          warnings: live,
          origin,
        },
        outcome: got.outcome,
      };
    }
    return {
      report: {
        status: 'unavailable',
        reason: 'upstream',
        officialUrl: AEMET_PAGE,
        lastKnown: got ? { fetchedAt: got.fetchedAt, warnings: live } : null,
      },
      outcome: got?.outcome ?? 'miss',
    };
  }

  async #load(old: Entry | null): Promise<Uint8Array<ArrayBuffer>> {
    const { upstream, now, log } = this.#o;
    try {
      // AEMET lists the whole state, so its answer also withdraws warnings.
      return jsonBytes({ source: 'aemet', warnings: await fetchAemet(upstream, now()) } satisfies Saved);
    } catch (e) {
      log(`warnings: AEMET: ${String(e)}`);
    }
    const warnings = await fetchMeteoalarm(upstream, now());
    // The second source is less exact: what AEMET had announced stays until it expires.
    const known: readonly OfficialWarning[] = old
      ? read(old).warnings.filter((w) => w.source === 'aemet' && w.expires > now())
      : [];
    return jsonBytes({ source: 'meteoalarm', warnings: [...known, ...warnings] } satisfies Saved);
  }
}
