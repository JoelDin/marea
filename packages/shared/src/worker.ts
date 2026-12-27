import { type ForecastTileId, type GroundTileId, type LatLon, type ScoreGrid } from './geo.ts';
import {
  type FishingWindow,
  type HomeAnswer,
  type HourInput,
  type Recommendation,
  type ScoreResult,
  type VetoReason,
  VETO_REASONS,
  type WindowSearch,
} from './scoring.ts';
import { SAFETY_LEVELS, type SafetyLevel, type WarningsReport } from './safety.ts';
import { type FishingMode, type SpeciesChoice, SPECIES_IDS, type SpeciesId } from './species.ts';
import { type SatelliteTile } from './api.ts';
import { type AppError } from './state.ts';
import { type Spot } from './spots.ts';
import { type TideSeries } from './tides.ts';
import { type UtcMs } from './units.ts';

/**
 * Two instances of the same worker script: "grid" draws the map, "spots" answers points and rankings, so a
 * ranking never delays the scrubber. The page fetches; workers never touch the network. Tile bytes are
 * transferred to the grid worker and copied to the spots worker.
 */
export type WorkerData =
  /** Still gzipped, as received. */
  | { readonly kind: 'forecast'; readonly id: ForecastTileId; readonly bytes: ArrayBuffer }
  | { readonly kind: 'seafloor' | 'coast'; readonly id: GroundTileId; readonly bytes: ArrayBuffer }
  | { readonly kind: 'tides'; readonly series: TideSeries }
  | { readonly kind: 'satellite'; readonly tile: SatelliteTile }
  | { readonly kind: 'warnings'; readonly report: WarningsReport };

export interface ScoreQuery {
  readonly species: SpeciesChoice;
  readonly mode: FishingMode;
  /** App clock when asked: horizon and age are measured from here. */
  readonly now: UtcMs;
}

export type WorkerRequest =
  | { readonly type: 'data'; readonly data: WorkerData }
  | { readonly type: 'dropData'; readonly kind: WorkerData['kind']; readonly ids: readonly string[] }
  /**
   * Replaces every earlier grid job: frames of an older epoch stop and are never delivered. Hours are
   * computed in the order given, nearest to the scrubber first, yielding to the message queue after each.
   */
  | {
      readonly type: 'grid';
      readonly epoch: number;
      readonly query: ScoreQuery;
      readonly grid: ScoreGrid;
      readonly hours: readonly UtcMs[];
    }
  | {
      readonly type: 'point';
      readonly id: number;
      readonly query: ScoreQuery;
      readonly point: LatLon;
      readonly hours: readonly UtcMs[];
    }
  | {
      readonly type: 'rank';
      readonly id: number;
      readonly query: ScoreQuery;
      readonly spots: readonly Spot[];
      readonly from: LatLon | null;
      readonly period: 'now' | 'week';
      /** Place whose sea state the home answer describes when nothing can be recommended. */
      readonly outlookAt: LatLon;
    }
  | { readonly type: 'cancel'; readonly id: number }
  /** Hands frame buffers back for reuse. */
  | { readonly type: 'recycle'; readonly buffers: readonly ArrayBuffer[] };

export interface ScoreFrame {
  readonly epoch: number;
  readonly grid: ScoreGrid;
  readonly t: UtcMs;
  /** 0 to 100; NO_SCORE where flags carry a veto. */
  readonly score: Uint8Array<ArrayBuffer>;
  readonly confidence: Uint8Array<ArrayBuffer>;
  readonly flags: Uint8Array<ArrayBuffer>;
  /** Only for 'any': index into SPECIES_IDS of the winner per cell. */
  readonly species: Uint8Array<ArrayBuffer> | null;
  /** True when some tile of the view had not arrived; a new frame follows when it does. */
  readonly partial: boolean;
}
export const NO_SCORE = 255;

/** bits 0-3 veto (0 = none, else index + 1), bits 4-5 safety level, bit 6 out of reach. */
export const packFlags = (veto: VetoReason | null, safety: SafetyLevel, outOfReach: boolean): number =>
  (veto === null ? 0 : VETO_REASONS.indexOf(veto) + 1) |
  (SAFETY_LEVELS.indexOf(safety) << 4) |
  (outOfReach ? 64 : 0);
export const unpackFlags = (f: number) => ({
  veto: (f & 15) === 0 ? null : (VETO_REASONS[(f & 15) - 1] ?? null),
  safety: SAFETY_LEVELS[(f >> 4) & 3]!,
  outOfReach: (f & 64) !== 0,
});
export const speciesFromIndex = (i: number): SpeciesId | null => SPECIES_IDS[i] ?? null;

export interface PointHour {
  readonly input: HourInput;
  /** One entry, or in 'any' mode every allowed species, best first. */
  readonly results: readonly ScoreResult[];
  readonly recommendation: Recommendation;
}
export interface RankedSpot {
  readonly spot: Spot;
  readonly distanceKm: number | null;
  readonly t: UtcMs;
  readonly result: Extract<ScoreResult, { kind: 'scored' }>;
  readonly window: FishingWindow | null;
  /** Equal numbers = equivalent (within 3 points of the best of the group). Starts at 1. */
  readonly tieGroup: number;
}
export interface Ranking {
  readonly ranked: readonly RankedSpot[];
  /** Spots left out, by first reason, so the list can say "12 no recomendados por oleaje". */
  readonly excluded: Readonly<Partial<Record<Recommendation['blocked'][number], number>>>;
  /** Only for period 'week'. */
  readonly answer: HomeAnswer | null;
}

export type WorkerResponse =
  | { readonly type: 'frame'; readonly frame: ScoreFrame }
  | {
      readonly type: 'point';
      readonly id: number;
      readonly hours: readonly PointHour[];
      readonly windows: WindowSearch;
    }
  | { readonly type: 'rank'; readonly id: number; readonly ranking: Ranking }
  | { readonly type: 'dataRejected'; readonly kind: WorkerData['kind']; readonly id: string }
  | { readonly type: 'failed'; readonly id: number | null; readonly error: AppError };

/** Buffers to list as transferables when posting a frame. */
export const frameTransfers = (f: ScoreFrame): ArrayBuffer[] =>
  [f.score, f.confidence, f.flags, f.species].flatMap((a) => (a ? [a.buffer] : []));
