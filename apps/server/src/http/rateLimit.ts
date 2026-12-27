import { isIPv6 } from 'node:net';
import { ServiceError } from '../upstream/errors.ts';

const MINUTE = 60_000;
/** Per address and minute, except `upstreamDay`. */
export const RATE_LIMITS = {
  api: 240,
  files: 1200,
  /**
   * Answers that need a new call to a provider. The first view of an empty server takes about 20, and whoever then
   * looks at another ría must not wait: three areas in a minute.
   */
  upstream: 60,
  /** The same per day. What protects the free services as a whole is the budget in upstream/openMeteo.ts. */
  upstreamDay: 400,
  /** Ground tiles built on demand. */
  build: 6,
  /** The same per day: depth and coast have 300 calls a day each for everybody. */
  buildDay: 100,
} as const;
export type RateClass = keyof typeof RATE_LIMITS;
/** What also counts against a limit for the day. */
const DAILY: Partial<Record<RateClass, RateClass>> = { upstream: 'upstreamDay', build: 'buildDay' };
const MAX_ADDRESSES = 20_000;

/** One person usually has a whole /64 of IPv6 addresses. */
export function addressKey(ip: string): string {
  const v4 = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip)?.[1];
  if (v4) return v4;
  if (!isIPv6(ip)) return ip;
  const [head = '', tail] = ip.split('%')[0]!.split('::');
  const left = head === '' ? [] : head.split(':');
  const right = tail === undefined || tail === '' ? [] : tail.split(':');
  const middle =
    tail === undefined ? [] : Array<string>(Math.max(0, 8 - left.length - right.length)).fill('0');
  return [...left, ...middle, ...right]
    .slice(0, 4)
    .map((x) => Number.parseInt(x || '0', 16).toString(16))
    .join(':');
}

/** The address of the visitor. `X-Forwarded-For` is believed only as far as our own proxies wrote it. */
export function clientAddress(
  socket: string | undefined,
  forwarded: string | undefined,
  proxies: number,
): string {
  if (proxies > 0 && forwarded) {
    const list = forwarded.split(',').map((x) => x.trim());
    const ip = list[Math.max(0, list.length - proxies)];
    if (ip) return addressKey(ip);
  }
  return addressKey(socket ?? 'unknown');
}

/** One charge for a request made of several loads. A refusal is one too: every part of the request gets it. */
export function chargeOnce(charge: (() => void) | undefined): () => void {
  let result: { readonly refusal: unknown } | 'paid' | null = null;
  return () => {
    if (result === null) {
      try {
        charge?.();
        result = 'paid';
      } catch (refusal) {
        result = { refusal };
      }
    }
    if (result !== 'paid') throw result.refusal;
  };
}

interface Window {
  since: number;
  count: number;
  /** Of the window just before. */
  before: number;
}
/**
 * Sliding windows of one minute, or of one day: the part of the previous window that is still inside counts too.
 * With fixed ones, two allowances could be spent together where one ends and the next begins.
 */
export class RateLimiter {
  readonly #now: () => number;
  readonly #seen = new Map<string, Window>();
  constructor(now: () => number = Date.now) {
    this.#now = now;
  }
  /** Counts `cost`, or throws `rateLimited` with the seconds left. What is refused counts nowhere. */
  take(kind: RateClass, address: string, cost = 1): void {
    const daily = DAILY[kind];
    const windows = [
      ...(daily ? [this.#open(daily, address, 1440 * MINUTE, cost)] : []),
      this.#open(kind, address, MINUTE, cost),
    ];
    for (const w of windows) w.count += cost;
  }

  #open(kind: RateClass, address: string, span: number, cost: number): Window {
    const now = this.#now();
    const id = `${kind} ${address}`;
    let w = this.#seen.get(id);
    if (!w || now - w.since >= 2 * span || now < w.since) w = { since: now, count: 0, before: 0 };
    else if (now - w.since >= span) w = { since: w.since + span, count: 0, before: w.count };
    // Written again at the end of the map: the first ones are those not seen for longest.
    this.#seen.delete(id);
    this.#seen.set(id, w);
    if (this.#seen.size > MAX_ADDRESSES) this.#seen.delete(this.#seen.keys().next().value!);

    const room = RATE_LIMITS[kind] - cost;
    if (w.count + w.before * (1 - (now - w.since) / span) > room) {
      const free =
        w.count > room
          ? w.since + span + span * (1 - room / w.count)
          : w.since + span * (1 - (room - w.count) / w.before);
      throw new ServiceError(
        'rateLimited',
        `${kind} from one address`,
        Math.max(1, Math.ceil((free - now) / 1000)),
      );
    }
    return w;
  }
}
