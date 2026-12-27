/** Signatures of the domain packages. Each package exports constants of these types; see docs/ARCHITECTURE.md. */
import { type Bounds, type GroundTileId, type LatLon } from './geo.ts';
import { type CoastTile, type SeafloorTile } from './ground.ts';
import { type OfficialWarning, type SafetyInput, type SafetyResult, type WarningsReport } from './safety.ts';
import {
  type BlockReason,
  type GroundInput,
  type HomeAnswer,
  type HourInput,
  type LightPhase,
  type QualityInput,
  type Recommendation,
  type SafetyOutlook,
  type ScoreResult,
  type WindowSearch,
} from './scoring.ts';
import { type SeasonState } from './regulations.ts';
import { type FishingMode, type SpeciesId } from './species.ts';
import {
  type TideCoefficient,
  type TideMoment,
  type TidePort,
  type TideSeries,
  type TideTurn,
} from './tides.ts';
import { type CivilDate } from './time.ts';
import { type RankedSpot } from './worker.ts';
import { type ModelSeaLevel, type UtcMs } from './units.ts';

export interface TidesApi {
  /** Cosine interpolation between the two turns around t; null outside the series. */
  tideAt: (series: TideSeries, t: UtcMs) => TideMoment | null;
  /** Estimated coefficient of the high water nearest to t; null for model series and ports without a unit. */
  tideCoefficient: (series: TideSeries, t: UtcMs) => TideCoefficient | null;
  /** Nearest selectable port, or null outside Galicia. */
  nearestTidePort: (point: LatLon) => TidePort | null;
  /** Parabola through each local extreme of hourly levels. Times are the raw model times plus `shiftMinutes`. */
  turnsFromModel: (
    levels: readonly { readonly t: UtcMs; readonly level: ModelSeaLevel | null }[],
    options: {
      readonly mean30d: ModelSeaLevel;
      readonly mslAboveLat: number | null;
      readonly shiftMinutes: number;
    },
  ) => TideTurn[];
  /** Median time difference in minutes (table minus model); null with fewer than 20 matched turns. */
  estimateShift: (model: readonly TideTurn[], table: readonly TideTurn[]) => number | null;
}

export interface SunMoonDay {
  readonly date: CivilDate;
  /** null when it does not happen that day. */
  readonly dawn: UtcMs | null;
  readonly sunrise: UtcMs | null;
  readonly sunset: UtcMs | null;
  readonly dusk: UtcMs | null;
  readonly moonrise: UtcMs | null;
  readonly moonset: UtcMs | null;
  readonly moonIllumination: number;
  /** 0 new, 0.5 full. */
  readonly moonPhase: number;
}
export interface AstroApi {
  sunMoonDay: (point: LatLon, date: CivilDate) => SunMoonDay;
  /** Degrees above the horizon, and whether it is before local solar noon. */
  sunAt: (point: LatLon, t: UtcMs) => { readonly altitudeDeg: number; readonly rising: boolean };
  moonPhaseAt: (t: UtcMs) => number;
  /** Night below -12 degrees, day above +8, dawn or dusk between. */
  lightPhase: (altitudeDeg: number, rising: boolean) => LightPhase;
}

export interface SafetyApi {
  assessSafety: (input: SafetyInput) => SafetyResult;
  /** Warnings that cover the place at t. A warning without a polygon covers every Galician point. */
  warningsAt: (report: WarningsReport, point: LatLon, t: UtcMs) => readonly OfficialWarning[];
  /** Summary of consecutive hours. `inputs[i]` is the input that gave `results[i]`. */
  safetyOutlook: (results: readonly SafetyResult[], inputs: readonly SafetyInput[]) => SafetyOutlook;
  /** The single gate for lists, windows, map labels, alerts and share text. */
  recommend: (input: {
    readonly mode: FishingMode;
    readonly safety: SafetyResult;
    readonly season: SeasonState;
    readonly result: ScoreResult;
    readonly sunUp: boolean;
    readonly horizonHours: number;
    readonly forecastExpired: boolean;
  }) => Recommendation;
}

/** Everything needed to score one place at one hour the same way the map does. */
export interface PlaceInput {
  readonly ground: GroundInput;
  /** Up to four model nodes; weights add up to 1 after dropping nodes without data. Empty = noOceanModel. */
  readonly nodes: readonly { readonly weight: number; readonly hour: HourInput }[];
  /** Values of the nearest node, exactly as received. These are the numbers shown to the user. */
  readonly shown: HourInput;
  readonly quality: QualityInput;
}
export interface HourVerdict {
  readonly t: UtcMs;
  readonly result: ScoreResult;
  readonly recommendation: Recommendation;
}
export interface ScoringApi {
  scorePlace: (place: PlaceInput, species: SpeciesId, mode: FishingMode) => ScoreResult;
  /** `hours` are consecutive. At most `limit` windows, best first, never overlapping. */
  findWindows: (hours: readonly HourVerdict[], limit: number) => WindowSearch;
  /** First-screen answer from the week ranking. `outlook` belongs to the user's place or the map centre. */
  homeAnswer: (
    ranked: readonly RankedSpot[],
    excluded: BlockCounts,
    outlook: SafetyOutlook,
    now: UtcMs,
  ) => HomeAnswer;
  /** Sorts by score, groups ties within 3 points of each group's best, orders a group by distance. */
  rankSpots: <T extends { readonly id: string; readonly score: number; readonly distanceKm: number | null }>(
    spots: readonly T[],
  ) => readonly (T & { readonly tieGroup: number })[];
}
export type BlockCounts = Readonly<Partial<Record<BlockReason, number>>>;

/** Network access is passed in, so the package has none and tests use fixtures. Each may reject. */
export interface GroundSources {
  /** GeoTIFF of EMODnet elevation relative to LAT, one value per 1/960 degree (level 1: 1/240). */
  depth: (area: Bounds, level: 0 | 1) => Promise<ArrayBuffer>;
  /** GEBCO OPeNDAP text, relative to mean sea level. */
  depthFallback: (area: Bounds) => Promise<string>;
  /** EMODnet Geology GeoJSON. */
  seabed: (area: Bounds) => Promise<unknown>;
  /** Overpass JSON of natural=coastline. */
  coastline: (area: Bounds) => Promise<unknown>;
}
export interface BathymetryApi {
  /** Rejects only when both depth sources fail; other losses show up in the headers. */
  buildGroundTiles: (
    id: GroundTileId,
    sources: GroundSources,
    now: UtcMs,
  ) => Promise<{ readonly seafloor: SeafloorTile; readonly coast: CoastTile }>;
}
