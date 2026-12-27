import { type MessageRef } from './i18n.ts';
import { type SafetyCause, type SafetyLevel, type SafetyResult } from './safety.ts';
import { type Spot } from './spots.ts';
import { type SeabedClass } from './ground.ts';
import { type FactorId, type FishingMode, type SpeciesId } from './species.ts';
import { type SeasonState } from './regulations.ts';
import { type TideCoefficient, type TideMoment } from './tides.ts';
import {
  type DirectionFrom,
  type DirectionTowards,
  type DepthBelowLat,
  type UtcMs,
  type WaterDepth,
} from './units.ts';

/** Why a place gets no index at all. Checked in this order; the first one is reported. */
export const VETO_REASONS = [
  'land',
  'closedZone',
  'closedZoneMargin',
  'dryNow',
  'tooDeep', // deeper than the species lives
  'tooFarOffshore',
  'noOceanModel', // no wave or ocean cell within 20 km
  'noDepth',
] as const;
export type VetoReason = (typeof VETO_REASONS)[number];

export type LightPhase = 'dawn' | 'day' | 'dusk' | 'night';

/** Static facts of one place, from the ground tiles. null = unknown: excluded from the index. */
export interface GroundInput {
  readonly state: 'land' | 'sea' | 'drying';
  readonly zone: 'none' | 'margin' | 'closed';
  readonly depth: DepthBelowLat | null;
  readonly slopeDeg: number | null;
  readonly reliefNearM: number | null;
  readonly reliefWideM: number | null;
  readonly headland: number | null;
  readonly seabed: SeabedClass;
  readonly shoreDistanceM: number;
  readonly toShore: DirectionTowards | null;
  readonly exposure: number;
  readonly smoothedSeafloor: boolean;
  readonly maskFromDepth: boolean;
}

/** One hour of one place. null = missing: excluded from the index and lowers confidence. */
export interface HourInput {
  readonly t: UtcMs;
  readonly seaTemperatureC: number | null;
  /** Change over the last 72 h. */
  readonly seaTemperatureTrendC: number | null;
  readonly currentMs: number | null;
  /** Total significant wave height; the curves were written for it. */
  readonly waveHeightM: number | null;
  readonly wavePeriodS: number | null;
  readonly waveFrom: DirectionFrom | null;
  readonly windMs: number | null;
  readonly windFrom: DirectionFrom | null;
  readonly cloudCover: number | null;
  /** hPa over the last 24 h. */
  readonly pressureTrendHpa: number | null;
  readonly tide: TideMoment | null;
  readonly coefficient: TideCoefficient | null;
  readonly sunAltitudeDeg: number;
  /** Morning or evening half of the day, to tell dawn from dusk. */
  readonly sunRising: boolean;
  /** 0 new, 0.5 full. */
  readonly moonPhase: number;
  /** mg/m3, median of nearby cells. */
  readonly chlorophyll: number | null;
  /** degC per km. */
  readonly temperatureFront: number | null;
}

/** What confidence needs to know besides the values. */
export interface QualityInput {
  readonly oceanDistanceKm: number | null;
  readonly horizonHours: number;
  /** Worst age of the model groups in use, 0 = fresh, 1 = at its hard limit. */
  readonly ageFraction: number;
  readonly tideSource: 'port' | 'model' | 'none';
  readonly inGalicia: boolean;
}

export interface FactorResult {
  readonly id: FactorId;
  /** 0 to 1, or null when the input is missing. */
  readonly suitability: number | null;
  /** Weight actually used: 0 when missing; the present ones add up to 1. */
  readonly weight: number;
  /** Whole points this factor takes off 100. Over all factors: sum(pointsLost) = 100 - score. */
  readonly pointsLost: number;
  /** True for the one factor whose low value also scales the whole index. */
  readonly limiting: boolean;
  /** favours >= 0.8, hurts <= 0.4. */
  readonly effect: 'favours' | 'neutral' | 'hurts' | 'missing';
  /** The value used, for example "14,5 °C". */
  readonly value: MessageRef;
}

export const CONFIDENCE_CAUSES = [
  'missingInputs',
  'oceanCellFar',
  'enclosedWater',
  'smoothedSeafloor',
  'approximateTide',
  'outsideGalicia',
  'longHorizon',
  'oldForecast',
  'speciesProfile',
] as const;
export type ConfidenceCause = (typeof CONFIDENCE_CAUSES)[number];
export interface Confidence {
  /** 0 to 100. */
  readonly value: number;
  readonly band: 'high' | 'medium' | 'low';
  /** Every multiplier below 0.95, strongest first. Never empty when the band is low. */
  readonly causes: readonly {
    readonly cause: ConfidenceCause;
    readonly multiplier: number;
    readonly message: MessageRef;
  }[];
}

/** Sentence as data; templates live at `explain.sentence.<template>`, lists are joined by Intl.ListFormat. */
export interface Explanation {
  readonly template: 'pros' | 'cons' | 'prosCons' | 'average' | 'vetoed';
  readonly species: SpeciesId;
  /** Noun phrases ("agua a 14,5 °C"), at most two. */
  readonly pros: readonly MessageRef[];
  /** Full clauses ("el mar está fuerte (2,8 m)"), at most two. */
  readonly cons: readonly MessageRef[];
}

export type ScoreResult =
  | {
      readonly kind: 'vetoed';
      readonly t: UtcMs;
      readonly species: SpeciesId;
      readonly score: 0;
      readonly veto: VetoReason;
      readonly explanation: Explanation;
    }
  | {
      readonly kind: 'scored';
      readonly t: UtcMs;
      readonly species: SpeciesId;
      /** 0 to 100, whole. "Índice de condiciones", never a probability. */
      readonly score: number;
      readonly factors: readonly FactorResult[];
      readonly confidence: Confidence;
      readonly depthNow: WaterDepth;
      /** Shore mode only: too far out to reach by casting. Shown dimmed, never ranked. */
      readonly outOfReach: boolean;
      readonly explanation: Explanation;
    };

/** The only answer to "may the app suggest this?". Built by @marea/safety, used by every list, label and link. */
export type BlockReason =
  | 'danger'
  | 'safetyUnknown'
  | 'vetoed'
  | 'closedSeason'
  | 'maybeClosedSeason'
  | 'nightFromBoat'
  | 'outOfReach'
  | 'lowConfidence'
  | 'forecastExpired'
  | 'beyondHorizon';
export interface Recommendation {
  readonly allowed: boolean;
  /** Danger always comes first. */
  readonly blocked: readonly BlockReason[];
  readonly safety: SafetyResult;
  readonly season: SeasonState;
}

/** 1 to 4 whole hours: [start, end). */
export interface FishingWindow {
  readonly start: UtcMs;
  readonly end: UtcMs;
  /** Mean of its hours. */
  readonly score: number;
  readonly peak: UtcMs;
  readonly species: SpeciesId;
  readonly confidence: Confidence;
  readonly safety: SafetyResult;
  readonly explanation: Explanation;
}
export type WindowSearch =
  | { readonly kind: 'windows'; readonly windows: readonly FishingWindow[] }
  /** Usable hours exist, none clearly better. `level` is their median. */
  | { readonly kind: 'flat'; readonly level: number }
  /**
   * No hour may be recommended. In a stormy week this is the normal answer, not an edge case, so it carries
   * enough to fill a whole screen: why, how long, and when that may change.
   */
  | {
      readonly kind: 'none';
      /** Most frequent first. */
      readonly blocked: readonly BlockReason[];
      readonly outlook: SafetyOutlook;
    };

/** How the danger evolves over the period, for one place and mode. */
export interface SafetyOutlook {
  readonly mode: FishingMode;
  readonly from: UtcMs;
  readonly to: UtcMs;
  /** Hours per level; they add up to the length of the period. */
  readonly hours: Readonly<Record<SafetyLevel, number>>;
  /** Cause behind most dangerous hours. */
  readonly mainCause: SafetyCause | null;
  /** Worst and calmest hour by wave height; null when waves are missing for the whole period. */
  readonly worst: { readonly t: UtcMs; readonly waveHeightM: number } | null;
  readonly calmest: { readonly t: UtcMs; readonly waveHeightM: number; readonly level: SafetyLevel } | null;
  /** First hour that is neither danger nor unknown; null = none in this forecast. Never a promise. */
  readonly firstUsable: UtcMs | null;
  /** Wave height over the next 48 h: falling or rising by more than 0.3 m. */
  readonly trend: 'rising' | 'steady' | 'falling' | 'unknown';
  /** The limit in force, shown as "límite propio de la app". */
  readonly waveLimitM: number;
}

/** What the first screen says, in this order of precedence. Every kind has its own designed screen. */
export type HomeAnswer =
  /** Fish now or later: best window among the ranked spots. */
  | {
      readonly kind: 'go';
      readonly spot: Spot;
      readonly window: FishingWindow;
      readonly isNow: boolean;
    }
  | { readonly kind: 'flat'; readonly spot: Spot; readonly level: number }
  /** Every hour of the week is dangerous or unknown for every spot in range. */
  | { readonly kind: 'noSafeWindow'; readonly outlook: SafetyOutlook }
  /** Safe hours exist, but none may be suggested: closed season, night from a boat, low confidence. */
  | {
      readonly kind: 'nothingSuitable';
      readonly blocked: readonly BlockReason[];
      readonly outlook: SafetyOutlook;
    }
  | { readonly kind: 'noSpots' };

/**
 * Splits `total` whole points in proportion to `shares`, so the parts add up exactly (largest remainder;
 * equal remainders go to the earlier entry).
 */
export function distributePoints(total: number, shares: readonly number[]): number[] {
  const sum = shares.reduce((a, b) => a + b, 0);
  if (!(sum > 0) || total <= 0) return shares.map(() => 0);
  const exact = shares.map((s) => (s / sum) * total);
  const out = exact.map(Math.floor);
  const order = exact
    .map((e, i) => ({ i, rest: e - Math.floor(e) }))
    .sort((a, b) => b.rest - a.rest || a.i - b.i);
  let left = Math.round(total) - out.reduce((a, b) => a + b, 0);
  for (const { i } of order) {
    if (left-- <= 0) break;
    out[i]!++;
  }
  return out;
}
