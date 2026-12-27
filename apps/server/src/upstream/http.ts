import { type UtcMs, MINUTE, SECOND } from '@marea/shared';
import { ServiceError } from './errors.ts';
import { type Ledger } from './ledger.ts';

const MB = 1024 * 1024;
/**
 * Every address this server may call. Nothing a visitor sends can add to it. `perDay` is a ceiling for the
 * whole server; Open-Meteo has its own finer count in openMeteo.ts.
 */
export const SOURCES = {
  marine: { host: 'marine-api.open-meteo.com', timeoutMs: 15_000, maxBytes: 12 * MB, perDay: null },
  weather: { host: 'api.open-meteo.com', timeoutMs: 15_000, maxBytes: 12 * MB, perDay: null },
  openMeteoGeocoding: { host: 'geocoding-api.open-meteo.com', timeoutMs: 8_000, maxBytes: MB, perDay: 1000 },
  photon: { host: 'photon.komoot.io', timeoutMs: 8_000, maxBytes: MB, perDay: 1500 },
  meteogalicia: { host: 'servizos.meteogalicia.gal', timeoutMs: 15_000, maxBytes: MB, perDay: 400 },
  aemet: { host: 'www.aemet.es', timeoutMs: 15_000, maxBytes: 5 * MB, perDay: 600 },
  meteoalarm: { host: 'feeds.meteoalarm.org', timeoutMs: 15_000, maxBytes: 20 * MB, perDay: 300 },
  coastwatch: { host: 'coastwatch.noaa.gov', timeoutMs: 30_000, maxBytes: 5 * MB, perDay: 300 },
  pfeg: { host: 'coastwatch.pfeg.noaa.gov', timeoutMs: 30_000, maxBytes: 5 * MB, perDay: 150 },
  emodnetDepth: { host: 'ows.emodnet-bathymetry.eu', timeoutMs: 60_000, maxBytes: 40 * MB, perDay: 300 },
  emodnetGeology: { host: 'drive.emodnet-geology.eu', timeoutMs: 60_000, maxBytes: 40 * MB, perDay: 600 },
  gebco: { host: 'dap.ceda.ac.uk', timeoutMs: 60_000, maxBytes: 20 * MB, perDay: 100 },
  overpass: { host: 'overpass-api.de', timeoutMs: 60_000, maxBytes: 40 * MB, perDay: 300 },
} as const satisfies Record<
  string,
  { host: string; timeoutMs: number; maxBytes: number; perDay: number | null }
>;
export type SourceName = keyof typeof SOURCES;
const HOSTS: ReadonlySet<string> = new Set(Object.values(SOURCES).map((s) => s.host));

/** Says what kind of program calls, not who runs it. Overpass refuses browser-like names. */
const USER_AGENT = 'coastal-forecast-server/1.0';

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;
export interface UpstreamRequest {
  readonly source: SourceName;
  /** Fixed in the adapters; only checked numbers and enumerated names are put into it. */
  readonly path: string;
  readonly query?: URLSearchParams | string;
  /** Sent as a form by POST. Only Overpass needs it. */
  readonly form?: URLSearchParams;
  /** For a place outside Galicia, which may use only half of the ceiling. */
  readonly elsewhere?: boolean;
  /** Before every attempt, also repeated ones. May throw to stop. */
  readonly onAttempt?: (attempt: number) => void;
}
export interface UpstreamAnswer {
  readonly contentType: string;
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly text: () => string;
  /** Throws `upstreamInvalid` unless the type says JSON and the body is JSON. */
  readonly json: () => unknown;
}

const RETRY_DELAYS = [1 * SECOND, 4 * SECOND];
/** Waiting longer than this inside one request helps nobody: the circuit opens instead. */
const LONGEST_INLINE_WAIT = 10 * SECOND;
const FAILURES_TO_OPEN = 5;
const OPEN_FIRST = 60 * SECOND;
const OPEN_MAX = 30 * MINUTE;

interface Circuit {
  failures: number;
  openUntil: number;
  openFor: number;
  /** One request tests a host whose rest is over; the others wait for its result. */
  testing: boolean;
}
export interface UpstreamOptions {
  readonly fetch: FetchLike;
  readonly now: () => UtcMs;
  readonly ledger: Ledger;
  readonly log: (message: string) => void;
  readonly sleep?: (ms: number) => Promise<void>;
  readonly random?: () => number;
  /** Tests shorten it. */
  readonly timeoutMs?: number;
}
const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

function retryAfterMs(header: string | null, now: number): number | null {
  if (header === null) return null;
  const seconds = /^\d+$/.test(header.trim()) ? Number(header) : (Date.parse(header) - now) / SECOND;
  return Number.isFinite(seconds) ? Math.min(24 * 60 * MINUTE, Math.max(0, seconds * SECOND)) : null;
}

class Transient extends Error {
  readonly code: 'upstreamDown' | 'timeout';
  readonly waitMs: number | null;
  constructor(code: 'upstreamDown' | 'timeout', message: string, waitMs: number | null = null) {
    super(message);
    this.code = code;
    this.waitMs = waitMs;
  }
}

/** The one door to the internet: fixed hosts, limits of time and size, retries and a circuit breaker per host. */
export class Upstream {
  readonly #o: UpstreamOptions;
  readonly #circuits = new Map<string, Circuit>();

  constructor(options: UpstreamOptions) {
    this.#o = options;
  }

  async request(r: UpstreamRequest): Promise<UpstreamAnswer> {
    const { now, ledger, log, sleep = wait, random = Math.random } = this.#o;
    const { host, perDay } = SOURCES[r.source];
    const circuit = this.#circuit(host);
    for (let attempt = 0; ; attempt++) {
      this.#enter(circuit, host);
      try {
        const costs: { name: string; cost: number; limit: number }[] =
          perDay === null ? [] : [{ name: r.source, cost: 1, limit: perDay }];
        if (perDay !== null && r.elsewhere)
          costs.push({ name: `${r.source}Elsewhere`, cost: 1, limit: perDay / 2 });
        if (!ledger.spend(costs)) {
          throw new ServiceError('budgetExhausted', `${host}: daily ceiling of ${perDay} reached`);
        }
        r.onAttempt?.(attempt);
        const answer = await this.#once(r);
        circuit.failures = 0;
        circuit.openFor = OPEN_FIRST;
        return answer;
      } catch (e) {
        if (!(e instanceof Transient)) throw e;
        log(`${host}: attempt ${attempt + 1}: ${e.message}`);
        circuit.failures++;
        const longWait = e.waitMs !== null && e.waitMs > LONGEST_INLINE_WAIT;
        if (longWait || circuit.failures >= FAILURES_TO_OPEN) {
          const rest = longWait ? e.waitMs : Math.max(e.waitMs ?? 0, circuit.openFor);
          // Requests that were already on their way fail together: that is one outage, not several.
          if (circuit.openUntil <= now()) circuit.openFor = Math.min(OPEN_MAX, circuit.openFor * 2);
          circuit.openUntil = Math.max(circuit.openUntil, now() + rest);
          throw new ServiceError(e.code, `${host}: ${e.message}`, Math.ceil(rest / SECOND));
        }
        // One more try after a silence is enough: the visitor has already waited its full length once.
        const delay = e.code === 'timeout' && attempt > 0 ? undefined : RETRY_DELAYS[attempt];
        if (delay === undefined) throw new ServiceError(e.code, `${host}: ${e.message}`);
        circuit.testing = false;
        await sleep(e.waitMs ?? delay * (0.5 + random()));
      } finally {
        circuit.testing = false;
      }
    }
  }

  #circuit(host: string): Circuit {
    let c = this.#circuits.get(host);
    if (!c) {
      c = { failures: 0, openUntil: 0, openFor: OPEN_FIRST, testing: false };
      this.#circuits.set(host, c);
    }
    return c;
  }
  #enter(c: Circuit, host: string): void {
    const left = c.openUntil - this.#o.now();
    if (left > 0 || c.testing) {
      throw new ServiceError('upstreamDown', `${host}: resting`, Math.max(1, Math.ceil(left / SECOND)));
    }
    if (c.failures >= FAILURES_TO_OPEN) c.testing = true;
  }

  async #once(r: UpstreamRequest): Promise<UpstreamAnswer> {
    const { host, timeoutMs, maxBytes } = SOURCES[r.source];
    const url = new URL(`https://${host}${r.path}`);
    if (r.query !== undefined) url.search = r.query.toString();
    if (url.protocol !== 'https:' || !HOSTS.has(url.host) || url.username || url.password) {
      throw new ServiceError('internal', `address not allowed: ${url.host}`);
    }
    const signal = AbortSignal.timeout(this.#o.timeoutMs ?? timeoutMs);
    try {
      const response = await this.#o.fetch(url.href, {
        method: r.form ? 'POST' : 'GET',
        headers: { 'user-agent': USER_AGENT, accept: '*/*' },
        redirect: 'error',
        signal,
        ...(r.form ? { body: r.form } : {}),
      });
      if (response.status === 429 || response.status >= 500) {
        await response.body?.cancel().catch(() => undefined);
        const pause = retryAfterMs(response.headers.get('retry-after'), this.#o.now());
        throw new Transient('upstreamDown', `HTTP ${response.status}`, pause);
      }
      if (response.status !== 200) {
        await response.body?.cancel().catch(() => undefined);
        throw new ServiceError('upstreamInvalid', `${host}: HTTP ${response.status}`);
      }
      const bytes = await readLimited(response, maxBytes, host);
      const contentType = response.headers.get('content-type') ?? '';
      const text = () => new TextDecoder().decode(bytes);
      return {
        contentType,
        bytes,
        text,
        json: () => {
          if (!/\bjson\b/i.test(contentType)) {
            throw new ServiceError(
              'upstreamInvalid',
              `${host}: expected JSON, got ${contentType || 'no type'}`,
            );
          }
          try {
            return JSON.parse(text()) as unknown;
          } catch {
            throw new ServiceError('upstreamInvalid', `${host}: broken JSON`);
          }
        },
      };
    } catch (e) {
      if (e instanceof ServiceError || e instanceof Transient) throw e;
      if (signal.aborted) throw new Transient('timeout', 'no answer in time');
      throw new Transient('upstreamDown', e instanceof Error ? e.message : String(e));
    }
  }
}

async function readLimited(r: Response, limit: number, host: string): Promise<Uint8Array<ArrayBuffer>> {
  if (!r.body) return new Uint8Array(0);
  const parts: Uint8Array[] = [];
  let total = 0;
  const reader = (r.body as ReadableStream<Uint8Array>).getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.length;
    if (total > limit) {
      await reader.cancel().catch(() => undefined);
      throw new ServiceError('upstreamInvalid', `${host}: answer over ${limit} bytes`);
    }
    parts.push(value);
  }
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}
