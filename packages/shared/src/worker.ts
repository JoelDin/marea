import { type ForecastTileId, type GroundTileId, type LatLon, type ScoreGrid } from './geo.ts';
import { type ForecastGroup, type ModelProvenance } from './forecast.ts';
import {
  type GroundInput,
  type HomeAnswer,
  type HourInput,
  type HourVerdict,
  type Recommendation,
  type SafetyOutlook,
  type ScoreResult,
  type ShownValues,
  type VetoReason,
  VETO_REASONS,
  type WindowSearch,
} from './scoring.ts';
import { SAFETY_LEVELS, type SafetyLevel, type WarningsReport } from './safety.ts';
import {
  type FishingMode,
  type MethodId,
  type SpeciesChoice,
  SPECIES_IDS,
  type SpeciesId,
} from './species.ts';
import { type SatelliteTile } from './api.ts';
import { type AppError } from './state.ts';
import { type Spot, type SpotWithGround } from './spots.ts';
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
  /**
   * Methods the user can fish with; empty = no filter. With 'any' it removes species that none of them
   * catches, the same on the map, the sheet and the lists. A species chosen by name is never removed.
   */
  readonly methods: readonly MethodId[];
  /** App clock when asked: horizon and age are measured from here. */
  readonly now: UtcMs;
}

/** Where distances are measured from. The screen always names it: "a 12 km de ti", "a 12 km de Xove". */
export interface DistanceOrigin {
  readonly kind: 'user' | 'mapAtOpening';
  readonly point: LatLon;
}
export interface RankCandidate extends SpotWithGround {
  readonly distanceKm: number;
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
      /** Those in view and of this mode: the cell of a spot is judged at the spot, as in the lists and the sheet. */
      readonly spots: readonly SpotWithGround[];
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
      /** Already filtered by mode and distance. */
      readonly spots: readonly RankCandidate[];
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
  /** The two textures of the map, RGBA, made in the worker so that the page only hands them to the card. */
  readonly drawn: {
    readonly values: Uint8Array<ArrayBuffer>;
    readonly masks: Uint8Array<ArrayBuffer>;
  } | null;
  /** True when some tile of the view had not arrived; a new frame follows when it does. */
  readonly partial: boolean;
  /** Afterwards the frame may not be shown as current: ScoreClient sends new ones by itself. */
  readonly validUntil: UtcMs;
}
export const NO_SCORE = 255;

/**
 * bits 0-3 veto (0 = none, else index + 1), bits 4-5 safety level, bit 6 out of reach, bit 7 not recommended.
 * Bit 7 is `!recommendation.allowed` of the same cell and hour, for any reason: closed season, night from a
 * boat, a key input missing... Codes, not amounts: never average or filter them.
 */
export const packFlags = (
  veto: VetoReason | null,
  safety: SafetyLevel,
  outOfReach: boolean,
  notRecommended: boolean,
): number =>
  (veto === null ? 0 : VETO_REASONS.indexOf(veto) + 1) |
  (SAFETY_LEVELS.indexOf(safety) << 4) |
  (outOfReach ? 64 : 0) |
  (notRecommended ? 128 : 0);
export const unpackFlags = (f: number) => ({
  veto: (f & 15) === 0 ? null : (VETO_REASONS[(f & 15) - 1] ?? null),
  safety: SAFETY_LEVELS[(f >> 4) & 3]!,
  outOfReach: (f & 64) !== 0,
  notRecommended: (f & 128) !== 0,
});
export const speciesFromIndex = (i: number): SpeciesId | null => SPECIES_IDS[i] ?? null;

export interface PointHour {
  /** What the index used, blended. */
  readonly input: HourInput;
  /** What the screen shows, from the nearest node. */
  readonly shown: ShownValues;
  readonly t: UtcMs;
  /**
   * One entry, or in 'any' mode every species left by season and method, in the order of `orderSpecies`. The
   * first is the one to show. Empty only when that filter leaves no species.
   */
  readonly verdicts: readonly HourVerdict[];
}
/** Everything about one place except its tides. */
export interface PointAnswer {
  /** The scored sea point: a tap on land moves to the nearest sea cell. */
  readonly point: LatLon;
  readonly movedKm: number;
  readonly ground: GroundInput;
  /** Nearest node of each group; null = that group has no data here. */
  readonly provenance: Readonly<Record<ForecastGroup, ModelProvenance | null>>;
  /** Days of the satellite values in use, the oldest of the nodes. null = none. They are averages of past days. */
  readonly satellite: { readonly chlorophyllDate: UtcMs | null; readonly frontDate: UtcMs | null };
  readonly hours: readonly PointHour[];
  readonly windows: WindowSearch;
  /** Always present, so the week of waves can be drawn on any screen. */
  readonly outlook: SafetyOutlook;
  readonly origin: 'live' | 'sample';
  readonly validUntil: UtcMs;
}
export interface RankedSpot {
  readonly spot: Spot;
  readonly distanceKm: number;
  readonly t: UtcMs;
  readonly result: Extract<ScoreResult, { kind: 'scored' }>;
  /** Always allowed in a list, but its safety may be `caution`, and the row must say so. */
  readonly recommendation: Recommendation;
  readonly search: WindowSearch;
  /** Equal numbers = equivalent (within 3 points of the best of the group). Starts at 1. */
  readonly tieGroup: number;
}
export interface Ranking {
  /** The best `ranking.maxSpots`. Groups may be longer than what is listed: see groupSizes. */
  readonly ranked: readonly RankedSpot[];
  /** Spots in each tie group, all counted, not only the listed ones. `groupSizes[0]` is group 1. */
  readonly groupSizes: readonly number[];
  /** Spots left out, by first reason, so the list can say "12 no recomendados por oleaje". */
  readonly excluded: Readonly<Partial<Record<Recommendation['blocked'][number], number>>>;
  /** Only for period 'week'. */
  readonly answer: HomeAnswer | null;
  readonly validUntil: UtcMs;
}

export type WorkerResponse =
  | { readonly type: 'frame'; readonly frame: ScoreFrame }
  | { readonly type: 'point'; readonly id: number; readonly answer: PointAnswer }
  | { readonly type: 'rank'; readonly id: number; readonly ranking: Ranking }
  | { readonly type: 'dataRejected'; readonly kind: WorkerData['kind']; readonly id: string }
  | { readonly type: 'failed'; readonly id: number | null; readonly error: AppError };

/** Buffers to list as transferables when posting a frame. */
export const frameTransfers = (f: ScoreFrame): ArrayBuffer[] =>
  [f.score, f.confidence, f.flags, f.species, f.drawn?.values, f.drawn?.masks].flatMap((a) =>
    a ? [a.buffer] : [],
  );
