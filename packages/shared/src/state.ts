import { type MessageRef } from './i18n.ts';
import { type UtcMs, utcMs } from './units.ts';
import { z } from './zod.ts';

/** Every failure the interface can show. Text lives at `error.<code>.title` and `error.<code>.body`. */
export const ERROR_CODES = [
  'offline', // no network and nothing saved
  'timeout',
  'serverUnreachable',
  'upstreamDown', // a data provider failed and there is no saved copy
  'upstreamInvalid', // it answered, but with something that is not data
  'budgetExhausted', // daily Open-Meteo ceiling reached
  'rateLimited',
  'badRequest',
  'notFound',
  'outsideCoverage', // outside Europe, or inland with no sea nearby
  'storageFull',
  'storageUnavailable', // private mode or blocked
  'importInvalid',
  'locationDenied',
  'locationUnavailable',
  'mapUnavailable', // no WebGL2
  'internal',
] as const;
export type ErrorCode = (typeof ERROR_CODES)[number];

export interface AppError {
  readonly code: ErrorCode;
  /** Whether a retry button makes sense. */
  readonly retryable: boolean;
  /** Seconds to wait, when the server said so. */
  readonly retryAfter?: number;
}
export const appError = (code: ErrorCode, retryAfter?: number): AppError => ({
  code,
  retryable: ![
    'badRequest',
    'notFound',
    'outsideCoverage',
    'importInvalid',
    'locationDenied',
    'mapUnavailable',
  ].includes(code),
  ...(retryAfter === undefined ? {} : { retryAfter }),
});

export type Result<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly error: AppError };
export const ok = <T>(value: T): Result<T> => ({ ok: true, value });
export const err = (error: AppError): Result<never> => ({ ok: false, error });

/** fresh: within its soft limit. stale: older, still usable, age shown. expired: shown as history only. */
export const FRESHNESS_LEVELS = ['fresh', 'stale', 'expired'] as const;
export type FreshnessLevel = (typeof FRESHNESS_LEVELS)[number];
export interface Freshness {
  readonly level: FreshnessLevel;
  readonly fetchedAt: UtcMs;
  readonly ageMs: number;
  /** Where this copy came from. */
  readonly via: 'network' | 'serverCache' | 'device';
}

/**
 * State of anything loaded. `ready` with a stale or expired freshness replaces a separate stale state, and
 * `refreshing`/`refreshError` keep old data on screen while a new copy loads or fails.
 */
export type Loadable<T> =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'empty'; readonly reason: EmptyReason }
  | { readonly status: 'error'; readonly error: AppError }
  | {
      readonly status: 'ready';
      readonly value: T;
      readonly freshness: Freshness;
      readonly refreshing: boolean;
      readonly refreshError?: AppError;
    };

/** Text at `empty.<reason>.title` and `.body`. */
export const EMPTY_REASONS = [
  'noFavourites',
  'noCatches',
  'noSearchResults',
  'noSpotsMatchFilters',
  'noSafeSpots', // spots exist, all of them blocked by safety
  'noWindow', // no usable window in the period
  'notEnoughCatches', // insights need more entries
  'noOceanModel', // no model cell close enough
] as const;
export type EmptyReason = (typeof EMPTY_REASONS)[number];

/**
 * Limits per kind of data, milliseconds. `soft` = refresh in the background, `hard` = stop recommending.
 * For warnings `hard` means "can no longer say there are none"; known ones still apply until they expire.
 */
const h = 3_600_000;
export const AGE_LIMITS = {
  weather: { soft: 4 * h, hard: 36 * h },
  waves: { soft: 8 * h, hard: 48 * h },
  ocean: { soft: 12 * h, hard: 72 * h },
  tides: { soft: 14 * 24 * h, hard: 400 * 24 * h },
  warnings: { soft: h / 6, hard: 2 * h },
  satellite: { soft: 24 * h, hard: 21 * 24 * h },
} as const;
export type AgedData = keyof typeof AGE_LIMITS;

/**
 * Until when a verdict may be shown as allowed: the next full hour, or the moment the first input reaches its
 * hard age. `inputs` are those in use; warnings do not count, because losing them never allows anything.
 */
export function validUntil(
  now: UtcMs,
  inputs: readonly { readonly kind: Exclude<AgedData, 'warnings'>; readonly fetchedAt: UtcMs }[],
): UtcMs {
  const nextHour = (Math.floor(now / h) + 1) * h;
  return utcMs(Math.min(nextHour, ...inputs.map((i) => i.fetchedAt + AGE_LIMITS[i.kind].hard)));
}
/** Check before showing anything as recommended. When false, show it as old and ask again. */
export const isCurrent = (verdict: { readonly validUntil: UtcMs }, now: UtcMs): boolean =>
  now < verdict.validUntil;

export function freshnessOf(kind: AgedData, fetchedAt: UtcMs, now: UtcMs, via: Freshness['via']): Freshness {
  const ageMs = Math.max(0, now - fetchedAt);
  const { soft, hard } = AGE_LIMITS[kind];
  return { level: ageMs <= soft ? 'fresh' : ageMs <= hard ? 'stale' : 'expired', fetchedAt, ageMs, via };
}

/** Body of every API error answer. */
export const zApiError = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    retryAfter: z.optional(z.number().check(z.minimum(0))),
  }),
});

/** A labelled note, for example why confidence is low. */
export interface Notice {
  readonly tone: 'info' | 'caution' | 'danger';
  readonly message: MessageRef;
}
