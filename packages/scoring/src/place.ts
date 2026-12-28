/** One place: the ground, its nodes, and the verdict of any species at any hour. */
import { regulationsFor, speciesProfile } from '@marea/config';
import { recommend, warningsAt, worstOfNodes } from '@marea/safety';
import {
  type FishingMode,
  type GroundInput,
  type HourVerdict,
  type LatLon,
  type OfficialWarning,
  type QualityInput,
  type SafetyInput,
  type SafetyResult,
  type ScoreQuery,
  type SeasonState,
  type SpeciesId,
  type UtcMs,
  type WarningsReport,
  GALICIA_BOUNDS,
  SPECIES_IDS,
  inBounds,
  seasonState,
} from '@marea/shared';
import { assessSafety } from '@marea/safety';
import { type NodeUse, type Sea, cellKm, hoursFrom } from './sea.ts';
import { scorePlace } from './scorePlace.ts';
import { withZone } from './zones.ts';

export interface Place {
  readonly point: LatLon;
  readonly ground: GroundInput;
  readonly mode: FishingMode;
  readonly nodes: readonly NodeUse[];
  readonly quality: Omit<QualityInput, 'horizonHours'>;
  readonly expired: boolean;
}

const RAD = Math.PI / 180;
export const NO_REPORT: WarningsReport = {
  status: 'unavailable',
  reason: 'upstream',
  officialUrl: 'https://www.aemet.es/es/eltiempo/prediccion/avisos',
  lastKnown: null,
};

/** What confidence needs, from the nodes in use. Written once: the kernel calls it for each cell too. */
export function qualityOf(
  nodes: readonly NodeUse[],
  lat: number,
  lon: number,
): Omit<QualityInput, 'horizonHours'> {
  const cosLat = Math.cos(lat * RAD);
  let km = 0;
  let known = 0;
  let across = false;
  let age = 0;
  let source: QualityInput['tideSource'] = nodes.length ? 'port' : 'none';
  for (const { node, weight } of nodes) {
    const d = cellKm(node, lat, lon, cosLat);
    if (d !== null) {
      km += weight * d;
      known += weight;
    }
    across ||= node.sources.waves?.acrossLand === true || node.sources.ocean?.acrossLand === true;
    age = Math.max(age, node.ageFraction);
    if (node.tide === null) source = 'none';
    else if (node.tide.source.kind === 'model' && source === 'port') source = 'model';
  }
  return {
    oceanDistanceKm: known > 0 ? km / known : null,
    cellAcrossLand: across,
    ageFraction: age,
    tideSource: source,
    inGalicia: inBounds({ lat, lon }, GALICIA_BOUNDS),
  };
}

export function placeAt(sea: Sea, point: LatLon, ground: GroundInput, mode: FishingMode): Place {
  const nodes = sea.nodesAt(point);
  return {
    point,
    ground: withZone(ground, point, mode),
    mode,
    nodes,
    quality: qualityOf(nodes, point.lat, point.lon),
    expired: nodes.some((n) => n.node.expired),
  };
}

/** Worst of the nodes in use, with the official warnings that cover the place. */
export function safetyAt(sea: Sea, place: Place, t: UtcMs): SafetyResult {
  const report = sea.data.warnings ?? NO_REPORT;
  const warnings: readonly OfficialWarning[] = warningsAt(report, place.point, t);
  const inputs: SafetyInput[] = place.nodes.map(({ node }) => ({
    ...node.safetyInput(t, place.mode, place.ground.exposure),
    warnings,
    warningsChecked: report.status === 'available',
  }));
  if (inputs.length === 0) {
    inputs.push({
      t,
      mode: place.mode,
      exposure: place.ground.exposure,
      cell: null,
      hours: [],
      warnings,
      warningsChecked: report.status === 'available',
      forecastExpired: false,
      leadHours: 0,
    });
  }
  return worstOfNodes(inputs.map(assessSafety));
}

const seasons = new Map<string, SeasonState>();
/** Season rules change at civil midnight, so one answer per species and hour can be kept. */
export function seasonAt(species: SpeciesId, t: UtcMs): SeasonState {
  const key = `${species} ${t}`;
  let s = seasons.get(key);
  if (!s) {
    if (seasons.size > 20_000) seasons.clear();
    seasons.set(key, (s = seasonState(regulationsFor(species), species, t)));
  }
  return s;
}

/**
 * Species to judge at one hour. A species chosen by name is always kept. With "any", those in a closed season,
 * or perhaps in one, and those that none of the chosen methods catches are left out.
 */
export function speciesFor(
  query: Pick<ScoreQuery, 'species' | 'mode' | 'methods'>,
  t: UtcMs,
): readonly SpeciesId[] {
  if (query.species !== 'any') return [query.species];
  return SPECIES_IDS.filter(
    (id) =>
      seasonAt(id, t).state === 'open' &&
      (query.methods.length === 0 ||
        speciesProfile(id).methods[query.mode].some((m) => query.methods.includes(m))),
  );
}

export function verdictAt(
  sea: Sea,
  place: Place,
  t: UtcMs,
  species: SpeciesId,
  safety: SafetyResult,
): HourVerdict {
  const horizonHours = hoursFrom(t, sea.now);
  const scored = scorePlace(
    {
      ground: place.ground,
      nodes: place.nodes.map(({ node, weight }) => ({ weight, hour: node.hour(t) })),
      quality: { ...place.quality, horizonHours },
    },
    species,
    place.mode,
  );
  // A place without nodes has no hour of its own.
  const result = scored.t === t ? scored : { ...scored, t };
  const main = place.nodes.length ? place.nodes.reduce((a, b) => (b.weight > a.weight ? b : a)).node : null;
  const recommendation = recommend({
    mode: place.mode,
    safety,
    season: seasonAt(species, t),
    result,
    sunUp: main?.sunUp(t) ?? false,
    horizonHours,
    forecastExpired: place.expired,
  });
  return { t, result, recommendation };
}
