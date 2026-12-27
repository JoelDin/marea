import {
  type AppError,
  type ErrorCode,
  type Result,
  type Schema,
  HEADER_AGE,
  HEADER_CACHE,
  SECOND,
  appError,
  err,
  ok,
  parseWith,
  zApiError,
} from '@marea/shared';

export type FetchLike = (url: string, init: { readonly signal: AbortSignal }) => Promise<Response>;

export interface Answer {
  readonly status: number;
  readonly bytes: Uint8Array<ArrayBuffer>;
  readonly type: string;
  /** Age the server gives, or null when it says nothing. */
  readonly ageMs: number | null;
  /** The server had it already. */
  readonly saved: boolean;
}

/** Waits before the second and third try. */
const RETRY_AFTER_MS = [SECOND, 3 * SECOND] as const;
/** A server that asks for more patience than this gets no second try: the visitor is told instead. */
const LONGEST_WAIT_MS = 5 * SECOND;
/** The server answers something within 25 s, or 50 s for ground built on demand. */
export const TIMEOUT_MS = 30 * SECOND;
export const GROUND_TIMEOUT_MS = 60 * SECOND;
const WORTH_RETRYING: readonly ErrorCode[] = ['serverUnreachable', 'upstreamDown', 'timeout', 'rateLimited'];

/** What an aborted caller gets. It has stopped listening, so nobody shows it. */
export const ABORTED: Result<never> = err(appError('internal'));

function errorOf(status: number, bytes: Uint8Array): AppError {
  let body: unknown = null;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    // A proxy in between answers with its own page.
  }
  const known = parseWith(zApiError as Schema<typeof zApiError._zod.output>, body);
  if (known.ok) return appError(known.value.error.code, known.value.error.retryAfter);
  if (status === 404) return appError('notFound');
  if (status === 429) return appError('rateLimited');
  if (status === 504) return appError('timeout');
  return appError(status >= 500 ? 'serverUnreachable' : 'badRequest');
}

export interface RequestOptions {
  readonly fetch: FetchLike;
  readonly online: () => boolean;
  readonly sleep: (ms: number) => Promise<void>;
}

/**
 * Without signal it still asks once: the service worker keeps the ground, the spots and the names, and answers.
 *
 * One GET with a time limit, retries with growing waits, and every failure as a typed error. Never throws.
 */
export async function request(
  o: RequestOptions,
  url: string,
  signal: AbortSignal,
  timeoutMs: number = TIMEOUT_MS,
): Promise<Result<Answer>> {
  for (let attempt = 0; ; attempt++) {
    if (signal.aborted) return ABORTED;
    const r = await once(o, url, signal, timeoutMs);
    if (r.ok || !WORTH_RETRYING.includes(r.error.code) || r.gaveUp) return r.ok ? r : err(r.error);
    const planned = RETRY_AFTER_MS[attempt];
    const wait = Math.max(planned ?? 0, (r.error.retryAfter ?? 0) * SECOND);
    if (planned === undefined || wait > LONGEST_WAIT_MS) return err(r.error);
    await o.sleep(wait);
  }
}

type Once =
  | { readonly ok: true; readonly value: Answer }
  /** `gaveUp`: it was our own time limit, and the visitor has waited enough. */
  | { readonly ok: false; readonly error: AppError; readonly gaveUp: boolean };

async function once(o: RequestOptions, url: string, signal: AbortSignal, timeoutMs: number): Promise<Once> {
  const abort = new AbortController();
  const stop = () => abort.abort();
  signal.addEventListener('abort', stop, { once: true });
  let late = false;
  const timer = setTimeout(() => {
    late = true;
    stop();
  }, timeoutMs);
  try {
    const res = await o.fetch(url, { signal: abort.signal });
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!res.ok) return { ok: false, error: errorOf(res.status, bytes), gaveUp: false };
    const age = res.headers.get(HEADER_AGE);
    const seconds = age === null || age.trim() === '' ? NaN : Number(age);
    const cache = res.headers.get(HEADER_CACHE);
    const value: Answer = {
      status: res.status,
      bytes,
      type: res.headers.get('content-type') ?? '',
      ageMs: Number.isFinite(seconds) && seconds >= 0 ? seconds * SECOND : null,
      saved: cache === 'hit' || cache === 'stale',
    };
    return { ok: true, value };
  } catch {
    if (signal.aborted) return { ok: false, error: appError('internal'), gaveUp: true };
    if (late) return { ok: false, error: appError('timeout'), gaveUp: true };
    return { ok: false, error: appError(o.online() ? 'serverUnreachable' : 'offline'), gaveUp: false };
  } finally {
    clearTimeout(timer);
    signal.removeEventListener('abort', stop);
  }
}

export function parseJson<T>(schema: Schema<T>, bytes: Uint8Array): Result<T> {
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return err(appError('upstreamInvalid'));
  }
  const r = parseWith(schema, json);
  return r.ok ? ok(r.value) : err(appError('upstreamInvalid'));
}

/**
 * One piece of work per key, shared by everybody who asks while it runs. A caller that aborts stops waiting at
 * once; the work itself is stopped only when nobody is left.
 */
export class Shared {
  readonly #running = new Map<string, { work: Promise<unknown>; abort: AbortController; waiting: number }>();

  /** The key fixes the type: it always begins with the kind of data. */
  async run<T>(
    key: string,
    signal: AbortSignal | undefined,
    work: (signal: AbortSignal) => Promise<Result<T>>,
  ): Promise<Result<T>> {
    if (signal?.aborted) return ABORTED;
    let job = this.#running.get(key);
    if (!job) {
      const abort = new AbortController();
      const mine = { work: Promise.resolve<unknown>(null), abort, waiting: 0 };
      mine.work = work(abort.signal)
        .catch(() => err(appError('internal')))
        .finally(() => {
          if (this.#running.get(key) === mine) this.#running.delete(key);
        });
      job = mine;
      this.#running.set(key, mine);
    }
    const current = job;
    current.waiting++;
    let left = (): void => undefined;
    const gone = new Promise<Result<never>>((done) => {
      left = () => done(ABORTED);
      signal?.addEventListener('abort', left, { once: true });
    });
    try {
      return (await Promise.race([current.work, gone])) as Result<T>;
    } finally {
      signal?.removeEventListener('abort', left);
      if (--current.waiting === 0 && signal?.aborted) {
        // A new caller must start again, not join something that is being stopped.
        if (this.#running.get(key) === current) this.#running.delete(key);
        current.abort.abort();
      }
    }
  }
}
