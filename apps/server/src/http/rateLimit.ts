import { isIPv6 } from 'node:net';
import { ServiceError } from '../upstream/errors.ts';

const MINUTE = 60_000;
/** Per address and minute, except `upstreamDay`. */
export const RATE_LIMITS = {
  api: 240,
  files: 1200,
  /**
   * Answers that need a new call to a provider. The first view of an empty server takes about 20, and whoever then
   * looks at another ría must not wait: three areas in a minute. The day's limit is what protects the free services.
   */
  upstream: 60,
  /** The same per day: the free services give one allowance for all visitors. */
  upstreamDay: 400,
  /** Ground tiles built on demand. */
  build: 6,
} as const;
export type RateClass = keyof typeof RATE_LIMITS;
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

/** Fixed windows of one minute, or of one day. */
export class RateLimiter {
  readonly #now: () => number;
  readonly #seen = new Map<string, { since: number; count: number }>();
  constructor(now: () => number = Date.now) {
    this.#now = now;
  }
  /** Counts one, or throws `rateLimited` with the seconds left. */
  take(kind: RateClass, address: string): void {
    if (kind === 'upstream') this.take('upstreamDay', address);
    const span = kind === 'upstreamDay' ? 1440 * MINUTE : MINUTE;
    const now = this.#now();
    const id = `${kind} ${address}`;
    let w = this.#seen.get(id);
    if (!w || now - w.since >= span) {
      this.#seen.delete(id);
      w = { since: now, count: 0 };
      this.#seen.set(id, w);
      if (this.#seen.size > MAX_ADDRESSES) this.#seen.delete(this.#seen.keys().next().value!);
    }
    if (w.count >= RATE_LIMITS[kind]) {
      throw new ServiceError(
        'rateLimited',
        `${kind} from one address`,
        Math.ceil((w.since + span - now) / 1000),
      );
    }
    w.count++;
  }
}
