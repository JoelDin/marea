import { type MessageRef } from './i18n.ts';
import { type LatLon } from './geo.ts';
import { type FishingMode } from './species.ts';
import { type UtcMs } from './units.ts';
import { z, zHttpsUrl, zUtcMs } from './zod.ts';

const limit = z
  .object({ caution: z.number(), danger: z.number() })
  .check(z.refine((l) => l.caution < l.danger, 'caution must be below danger'));
const modeLimits = z.object({
  waveHeightM: limit,
  /** 0.49 * Hs^2 * mean period, kW per metre: catches long swell of moderate height. */
  wavePowerKwM: limit,
  windMs: limit,
  gustMs: limit,
  /** Danger below `danger`, caution below `caution`. */
  visibilityM: z.object({ caution: z.number(), danger: z.number() }),
});
export const zSafetyConfig = z.object({
  version: z.int(),
  /** Shown wherever a limit is shown: these are the app's own cautious limits, not official ones. */
  basis: z.literal('appPrecaution'),
  /** Shore with exposure up to `exposedAbove`. */
  shore: modeLimits,
  /** Exposed rock and open beaches: exposure over `exposedAbove`, or unknown. */
  shoreExposed: modeLimits,
  boat: modeLimits,
  exposedAbove: z.number().check(z.minimum(0), z.maximum(1)),
  /** Harbours and inner rías: up to this exposure the open-sea wave says nothing about the water inside. */
  shelteredUpTo: z.number().check(z.minimum(0), z.maximum(1)),
  thunderCodes: z.array(z.int()),
  capeCautionJkg: z.number(),
  /**
   * Days ahead the wave forecast is too loose to trust a figure just under the limit: from `afterHours` on, a wave
   * over this share of the limit is "not known yet", which is not recommended either.
   */
  farAhead: z.array(
    z.object({ afterHours: z.number(), share: z.number().check(z.minimum(0), z.maximum(1)) }),
  ),
  /** An hour is judged by the worst hour within this many hours. */
  neighbourHours: z.int(),
});
export type SafetyConfig = z.infer<typeof zSafetyConfig>;

export const WARNING_LEVELS = ['yellow', 'orange', 'red'] as const;
export const zWarning = z.object({
  id: z.string(),
  source: z.enum(['aemet', 'meteoalarm']),
  level: z.enum(WARNING_LEVELS),
  type: z.enum(['coastal', 'wind', 'thunderstorm', 'rain', 'fog', 'other']),
  onset: zUtcMs,
  expires: zUtcMs,
  /** Text from the source in its own language, shown as a quotation. */
  headline: z.string().check(z.maxLength(400)),
  areaName: z.string().check(z.maxLength(200)),
  /** AEMET zone or EMMA_ID, for example 712701 or ES845. */
  areaCodes: z.array(z.string()),
  /** Rings of [lon, lat]; null when the source gives none, and the warning then covers all of Galicia. */
  polygon: z.nullable(z.array(z.array(z.tuple([z.number(), z.number()])))),
  url: zHttpsUrl,
});
export type OfficialWarning = z.infer<typeof zWarning>;

/**
 * `unavailable` must never be shown as "no warnings". A warning applies until its own `expires`, however old
 * the copy is: the server and the DataClient both keep the last good list and hand it over as `lastKnown`.
 */
export const zWarningsReport = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('available'),
    source: z.enum(['aemet', 'meteoalarm']),
    fetchedAt: zUtcMs,
    warnings: z.array(zWarning),
    origin: z.enum(['live', 'sample']),
  }),
  z.object({
    status: z.literal('unavailable'),
    reason: z.enum(['upstream', 'notCovered']),
    officialUrl: zHttpsUrl,
    /** Last list that was read. null = never read. It proves warnings, never their absence. */
    lastKnown: z.nullable(z.object({ fetchedAt: zUtcMs, warnings: z.array(zWarning) })),
  }),
]);
export type WarningsReport = z.infer<typeof zWarningsReport>;

/** unknown = waves, period, wind, gust, visibility or weather code are missing for the hour or a neighbour. It is not "safe": the spot is not recommended. */
export const SAFETY_LEVELS = ['ok', 'caution', 'unknown', 'danger'] as const;
export type SafetyLevel = (typeof SAFETY_LEVELS)[number];
/** Later in the list wins when several apply. */
export const worstSafety = (levels: readonly SafetyLevel[]): SafetyLevel =>
  SAFETY_LEVELS[Math.max(0, ...levels.map((l) => SAFETY_LEVELS.indexOf(l)))]!;

export const SAFETY_CAUSES = [
  'waveHeight',
  'wavePower',
  'wind',
  'gust',
  'visibility',
  'thunder',
  'stormEnergy',
  /** Exposed shore at night: the wave that sweeps the rock cannot be seen coming. */
  'darkness',
  'officialWarning',
  /** The sea outside is over the limit, and nobody measures it inside. Never recommended. */
  'shelteredWaves',
  /** Under the limit, but too near it for a forecast days ahead. */
  'wavesTooFarAhead',
  'missingWaves',
  'missingPeriod',
  'missingWind',
  'missingGust',
  /** Weather code or visibility (level unknown), or storm energy or rain (level caution). */
  'missingWeather',
  /** The hour before or after is not in the forecast. */
  'missingNeighbour',
  'expiredForecast',
] as const;
export type SafetyCause = (typeof SAFETY_CAUSES)[number];
export interface SafetyReason {
  readonly cause: SafetyCause;
  readonly level: Exclude<SafetyLevel, 'ok'>;
  readonly message: MessageRef;
  /**
   * Number, limit, hour and model cell that decided. The sheet shows the nearest cell, but the worst of up to
   * four decides, so the text must name it: "2,7 m en la celda a 14 km". null for causes without a number.
   */
  readonly decidedBy: {
    readonly value: number;
    readonly limit: number;
    readonly t: UtcMs;
    readonly cell: LatLon | null;
  } | null;
  readonly warning?: OfficialWarning;
}
export interface SafetyResult {
  readonly t: UtcMs;
  readonly mode: FishingMode;
  readonly level: SafetyLevel;
  /** Worst first. Empty only when level is ok. */
  readonly reasons: readonly SafetyReason[];
  /** False when the warnings service could not be read, even if `lastKnown` gave some; the interface says so beside the level. */
  readonly warningsChecked: boolean;
}
/**
 * One model node. Plain numbers in SI units, null when missing. Wave values are never reduced for shelter.
 * A place uses up to four nodes: judge each and join them with `worstOfNodes`.
 */
export interface SafetyInput {
  readonly t: UtcMs;
  readonly mode: FishingMode;
  /** Of the place, 0 to 1. null = unknown: the exposed limits apply. */
  readonly exposure: number | null;
  /** Real wave cell behind these values. */
  readonly cell: LatLon | null;
  /** The hour itself and its neighbours. One that is not in the list counts as missing. */
  readonly hours: readonly {
    readonly t: UtcMs;
    readonly waveHeightM: number | null;
    readonly wavePeriodS: number | null;
    readonly windMs: number | null;
    readonly gustMs: number | null;
    readonly visibilityM: number | null;
    readonly weatherCode: number | null;
    readonly capeJkg: number | null;
    readonly precipitationMm: number | null;
  }[];
  /** Already filtered to this place. */
  readonly warnings: readonly OfficialWarning[];
  readonly warningsChecked: boolean;
  readonly forecastExpired: boolean;
  /** Hours from now to `t`. */
  readonly leadHours: number;
  /** Part of the hour is dark, past civil twilight. */
  readonly dark?: boolean;
}
