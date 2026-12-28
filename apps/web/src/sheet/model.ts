import {
  type BlockReason,
  type FactorResult,
  type FishingMode,
  type LatLon,
  type PointHour,
  type Regulation,
  type SafetyResult,
  type ScoreResult,
  type SpeciesId,
  type SpotWithGround,
  type TideSeries,
  type UtcMs,
  type VetoReason,
  type WindowSearch,
  type SpeciesChoice,
  type ZoneProperties,
  type ZonesConfig,
  BLOCK_REASONS,
  GALICIA_BOUNDS,
  RULE_EXPIRY_NOTICE_MS,
  distanceKm,
  floorHour,
  inBounds,
  regulationStatus,
} from '@marea/shared';
import { type PointForecast } from '../contracts.ts';

type Scored = Extract<ScoreResult, { kind: 'scored' }>;

/**
 * What the top of the sheet may say about one hour. The order matters: danger comes before anything else, and
 * only `open` lets the index stand without a warning above it.
 */
export type Verdict =
  /** The forecast is old or from another hour: nothing may be shown as current. */
  | { readonly kind: 'expired' }
  /** The chosen methods leave no species. */
  | { readonly kind: 'noSpecies' }
  | {
      readonly kind: 'danger';
      readonly safety: SafetyResult;
      readonly veto: VetoReason | null;
      readonly scored: Scored | null;
    }
  | { readonly kind: 'vetoed'; readonly safety: SafetyResult; readonly veto: VetoReason }
  | {
      readonly kind: 'blocked';
      readonly safety: SafetyResult;
      readonly scored: Scored;
      readonly blocked: readonly BlockReason[];
      /** The index could be far too high, or is not of today: it is not shown as a figure. */
      readonly hideIndex: boolean;
    }
  | { readonly kind: 'open'; readonly safety: SafetyResult; readonly scored: Scored };

/** With the safety unknown there is no index either: "65, good conditions" is read before any warning. */
const HIDE_INDEX: readonly BlockReason[] = ['forecastExpired', 'beyondHorizon', 'past', 'missingKeyInput'];

export function verdictOf(hour: PointHour | null, current: boolean): Verdict {
  if (!hour) return { kind: 'expired' };
  const first = hour.verdicts[0];
  if (!first) return { kind: 'noSpecies' };
  const { result, recommendation } = first;
  const { safety, blocked } = recommendation;
  const scored = result.kind === 'scored' ? result : null;
  const veto = result.kind === 'vetoed' ? result.veto : null;
  // Old data still proves danger: it is said even when nothing else may be.
  if (safety.level === 'danger') return { kind: 'danger', safety, veto, scored };
  if (!current || blocked.includes('forecastExpired')) return { kind: 'expired' };
  if (!scored) return { kind: 'vetoed', safety, veto: veto ?? 'noOceanModel' };
  if (!recommendation.allowed || blocked.length > 0)
    return {
      kind: 'blocked',
      safety,
      scored,
      blocked,
      hideIndex: safety.level === 'unknown' || blocked.some((b) => HIDE_INDEX.includes(b)),
    };
  return { kind: 'open', safety, scored };
}

export const hourAt = (hours: readonly PointHour[], time: UtcMs): PointHour | null => {
  const t = floorHour(time);
  return hours.find((h) => h.t === t) ?? null;
};

export type Word = 'poor' | 'fair' | 'good' | 'veryGood';
export const wordFor = (score: number): Word =>
  score < 40 ? 'poor' : score < 60 ? 'fair' : score < 75 ? 'good' : 'veryGood';

export const onlyVetoed = (search: WindowSearch): boolean =>
  search.kind === 'none' && search.blocked.every((b) => b === 'vetoed');
/** Danger first, whatever is more frequent. */
export const orderBlocks = (blocked: readonly BlockReason[]): readonly BlockReason[] =>
  BLOCK_REASONS.filter((b) => blocked.includes(b));

/** Heaviest loss first; those without data at the end. Equal losses keep the order of the engine. */
export const orderFactors = (factors: readonly FactorResult[]): readonly FactorResult[] =>
  [...factors].sort(
    (a, b) => Number(a.effect === 'missing') - Number(b.effect === 'missing') || b.pointsLost - a.pointsLost,
  );

/** Water over the bottom at that hour. Without a port table the height above the chart's zero is not known. */
export const depthAt = (hour: PointHour | null, { ground }: Pick<PointForecast, 'ground'>): number | null => {
  if (ground.depth === null) return null;
  const level = hour?.input.tide?.level;
  return Math.max(0, ground.depth + (level?.datum === 'lat' ? level.height : 0));
};

/** Metres the bottom goes up or down over 100 m, from the slope of the map. Null when it says nothing. */
export const changePer100m = (slopeDeg: number | null): number | null => {
  if (slopeDeg === null) return null;
  const change = Math.tan((slopeDeg * Math.PI) / 180) * 100;
  return change >= 1 ? change : null;
};

/** 5 km from land, "from sea to land" means nothing. */
export const SHORE_RELATION_MAX_M = 5000;
/** Under this speed the direction of a current is noise. */
export const CURRENT_DIRECTION_MIN = 0.1;

export interface Rule {
  readonly rule: Regulation;
  readonly status: 'upcoming' | 'inForce' | 'unconfirmed';
  /** In force, but not for much longer than the notice period. */
  readonly endsSoon: boolean;
}
export type Rules =
  | { readonly kind: 'unknownArea' }
  | { readonly kind: 'known'; readonly species: readonly Rule[]; readonly general: readonly Rule[] };

/**
 * Rules at an hour. Expired ones stay, marked: a rule that ended is more likely to have been renewed than to have
 * disappeared. We only read the law of Galicia, so anywhere else the answer is "unknown", never "none".
 */
export function rulesAt(
  point: LatLon,
  species: SpeciesId | null,
  mode: 'shore' | 'boat',
  t: UtcMs,
  all: readonly Regulation[],
  inPort = false,
): Rules {
  if (!inBounds(point, GALICIA_BOUNDS)) return { kind: 'unknownArea' };
  const rules = all
    .filter((r) => r.mode === 'both' || r.mode === mode)
    .map((rule): Rule => {
      const status = regulationStatus(rule, t);
      return {
        rule,
        status,
        endsSoon: status === 'inForce' && rule.validTo !== null && rule.validTo - t < RULE_EXPIRY_NOTICE_MS,
      };
    });
  // Rules for everybody that matter right here are not folded away: lights for squid, harbour rules in a harbour.
  const isHere = ({ rule }: Rule) =>
    species !== null &&
    ((rule.id === 'no-lights' && species === 'calamar') || (rule.id === 'ports' && inPort));
  return {
    kind: 'known',
    species: rules.filter((r) => (r.rule.speciesId !== null && r.rule.speciesId === species) || isHere(r)),
    general: rules.filter((r) => r.rule.speciesId === null && !isHere(r)),
  };
}

/** Same place: closer than the cell of the seafloor map. */
export const SAME_SPOT_KM = 0.06;
export const spotAt = (spots: readonly SpotWithGround[], p: LatLon): SpotWithGround | null =>
  spots.find((s) => distanceKm(s.spot, p) < SAME_SPOT_KM) ?? null;

/** Nearest spots that have a name of their own, without repeating the name. */
export function namedNear(
  spots: readonly SpotWithGround[],
  p: LatLon,
  count: number,
  maxKm: number,
): readonly { readonly spot: SpotWithGround['spot']; readonly name: string; readonly km: number }[] {
  const seen = new Set<string>();
  return spots
    .flatMap(({ spot }) => {
      const km = distanceKm(p, spot);
      return spot.label.kind === 'place' && km <= maxKm ? [{ spot, name: spot.label.name, km }] : [];
    })
    .sort((a, b) => a.km - b.km)
    .filter((x) => !seen.has(x.name) && seen.add(x.name))
    .slice(0, count);
}

export const turnsBetween = (series: TideSeries, from: UtcMs, to: UtcMs) =>
  series.turns.filter((turn) => turn.t >= from && turn.t < to);

/** Highest whole step that gives two to five marks. */
export function heightTicks(min: number, max: number): readonly number[] {
  const step = max - min > 5 ? 2 : 1;
  const out: number[] = [];
  for (let h = Math.ceil(min / step) * step; h <= max + 1e-9; h += step) out.push(h === 0 ? 0 : h);
  return out;
}

/** Two places are only told apart by more than this many points. */
export const CLEAR_DIFFERENCE = 5;
export type Comparison = 'none' | 'equal' | 0 | 1;
/** Which of the two is better, only when both may be recommended. */
export function compareVerdicts(a: Verdict, b: Verdict): Comparison {
  if (a.kind !== 'open' || b.kind !== 'open') return 'none';
  const d = a.scored.score - b.scored.score;
  const low = a.scored.confidence.band === 'low' || b.scored.confidence.band === 'low';
  if (low || Math.abs(d) <= CLEAR_DIFFERENCE) return 'equal';
  return d > 0 ? 0 : 1;
}

/** The result whose figure may be shown, or null. */
export const shownResult = (v: Verdict): Scored | null =>
  v.kind === 'open' || (v.kind === 'blocked' && !v.hideIndex) ? v.scored : null;

type Ring = readonly (readonly number[])[];
const inRing = ([x, y]: readonly [number, number], ring: Ring): boolean => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax = 0, ay = 0] = ring[i]!;
    const [bx = 0, by = 0] = ring[j]!;
    if (ay > y !== by > y && x < ((bx - ax) * (y - ay)) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};
/** The closed zone that vetoes a point: the one around it, or the nearest whose margin reaches it. */
export function zoneAt(
  zones: ZonesConfig,
  p: LatLon,
  mode: FishingMode,
  species: SpeciesChoice = 'any',
): ZoneProperties | null {
  let best: { readonly zone: ZoneProperties; readonly km: number } | null = null;
  for (const { properties: zone, geometry } of zones.features) {
    if (!zone.closedModes.includes(mode)) continue;
    if (zone.onlySpecies && !zone.onlySpecies.some((id) => id === species)) continue;
    for (const [outer = []] of geometry.coordinates) {
      const km = inRing([p.lon, p.lat], outer)
        ? 0
        : Math.min(...outer.map(([lon = 0, lat = 0]) => distanceKm(p, { lat, lon })));
      // Corners may be far apart along an edge, so the margin is taken with room to spare.
      if (km <= zone.marginM / 1000 + 1 && km < (best?.km ?? Infinity)) best = { zone, km };
    }
  }
  return best?.zone ?? null;
}
