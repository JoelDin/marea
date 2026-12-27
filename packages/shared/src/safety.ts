import { type MessageRef } from './i18n.ts';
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
  shore: modeLimits,
  boat: modeLimits,
  thunderCodes: z.array(z.int()),
  capeCautionJkg: z.number(),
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

/** `unavailable` must never be shown as "no warnings". */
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
  }),
]);
export type WarningsReport = z.infer<typeof zWarningsReport>;

/** unknown = waves or wind are missing. It is not "safe": the spot is not recommended. */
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
  'officialWarning',
  'missingWaves',
  'missingWind',
  'expiredForecast',
] as const;
export type SafetyCause = (typeof SAFETY_CAUSES)[number];
export interface SafetyReason {
  readonly cause: SafetyCause;
  readonly level: Exclude<SafetyLevel, 'ok'>;
  readonly message: MessageRef;
  readonly warning?: OfficialWarning;
}
export interface SafetyResult {
  readonly t: UtcMs;
  readonly mode: FishingMode;
  readonly level: SafetyLevel;
  /** Worst first. Empty only when level is ok. */
  readonly reasons: readonly SafetyReason[];
  /** False when the warnings service could not be read; the interface says so beside the level. */
  readonly warningsChecked: boolean;
}
/** Plain numbers in SI units, null when missing. Wave values are never reduced for shelter. */
export interface SafetyInput {
  readonly t: UtcMs;
  readonly mode: FishingMode;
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
}
