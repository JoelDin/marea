/** Answers to a tap and to a ranking, from the data the worker holds. */
import { scoringConfig } from '@marea/config';
import { safetyOutlook } from '@marea/safety';
import {
  type BlockReason,
  type FishingMode,
  type ForecastGroup,
  type GroundInput,
  type HourVerdict,
  type LatLon,
  type ModelProvenance,
  type PointAnswer,
  type PointHour,
  type RankCandidate,
  type RankedSpot,
  type Ranking,
  type SafetyOutlook,
  type SafetyResult,
  type ScoreQuery,
  type UtcMs,
  BLOCK_REASONS,
  FORECAST_GROUPS,
  GROUND_CELLS_PER_DEGREE,
  HORIZON_HOURS,
  addHours,
  distanceKm,
  floorHour,
  speciesFromIndex,
  validUntil,
  utcMs,
} from '@marea/shared';
import { blendHours } from './blend.ts';
import { cellsOf } from './cells.ts';
import { homeAnswer } from './home.ts';
import { type HourArrays, NO_REASON, computeHour } from './kernel.ts';
import { orderSpecies } from './orderSpecies.ts';
import { type Place, placeAt, safetyAt, speciesFor, verdictAt } from './place.ts';
import { rankSpots } from './rank.ts';
import { GroundReader, type NodeUse, type Sea, UNKNOWN_GROUND, nearestPerGroup, shownAt } from './sea.ts';
import { type LightHour, findWindows, searchRuns, searchWindows } from './windows.ts';

/** Lets other messages in, and says whether to go on. */
export type Pause = () => Promise<boolean>;
/** Thrown inside a job that was cancelled; the engine drops it in silence. */
export class Cancelled extends Error {
  override name = 'Cancelled';
}
/** A tap this far inland gets the nearest water; farther, there is nothing to answer. */
const MAX_MOVE_KM = 5;
/** Half a cell of the score at the opening zoom. */
const BESIDE_KM = 0.35;
const WINDOWS = 3;
const HOURS_PER_STEP = 24;

const breathe = async (pause: Pause): Promise<void> => {
  if (!(await pause())) throw new Cancelled();
};

/** Groups in use with their age, for `validUntil`. */
function inputsOf(nodes: Iterable<NodeUse['node']>) {
  const oldest = new Map<ForecastGroup, UtcMs>();
  for (const { tile } of nodes) {
    for (const g of FORECAST_GROUPS) {
      const at = tile?.header.groups[g].fetchedAt ?? null;
      if (at !== null && at < (oldest.get(g) ?? Infinity)) oldest.set(g, at);
    }
  }
  return [...oldest].map(([kind, fetchedAt]) => ({ kind, fetchedAt }));
}
export const verdictEnd = (now: UtcMs, nodes: Iterable<NodeUse['node']>): UtcMs =>
  validUntil(now, inputsOf(nodes));

export interface GroundFound {
  readonly point: LatLon;
  readonly movedKm: number;
  readonly ground: GroundInput;
}
const fishable = (g: GroundInput): boolean =>
  g.zone === 'none' && g.shoreDistanceM <= scoringConfig().shoreReachM && (g.depth === null || g.depth > 0);
/** Rings of cells outwards. A cell is narrower than tall, so the search goes one ring past the first hit. */
function nearestCell(
  reader: GroundReader,
  p: LatLon,
  level: 0 | 1,
  reachKm: number,
  accept: (g: GroundInput) => boolean,
): GroundFound | null {
  const step = 1 / GROUND_CELLS_PER_DEGREE[level];
  const centre = (v: number) => (Math.floor(v / step) + 0.5) * step;
  const [lat0, lon0] = [centre(p.lat), centre(p.lon)];
  const kmPerCell = step * 111.195 * Math.cos((p.lat * Math.PI) / 180);
  let best: GroundFound | null = null;
  for (let r = 1; r <= Math.ceil(reachKm / kmPerCell); r++) {
    if (best && r * kmPerCell > best.movedKm) break;
    for (let a = -r; a <= r; a++) {
      const ring = [[-r, a], [r, a], [a, -r], [a, r]] as const; // prettier-ignore
      for (const [dy, dx] of ring) {
        const point = { lat: lat0 + dy * step, lon: lon0 + dx * step };
        const i = reader.seek(point.lat, point.lon);
        if (i < 0 || reader.isLand(i)) continue;
        const km = distanceKm(p, point);
        if (km > reachKm || (best && km >= best.movedKm)) continue;
        const ground = reader.read(i);
        if (accept(ground)) best = { point, movedKm: km, ground };
      }
    }
  }
  return best;
}
/**
 * The cell under a tap, or the nearest one with water when it is land. null = no water within reach. The fine
 * ground is used when it is there, else the coarse one.
 */
export function groundNear(sea: Sea, p: LatLon, mode?: FishingMode): GroundFound | null {
  for (const level of [0, 1] as const) {
    const reader = new GroundReader(sea.data, level);
    const here = reader.seek(p.lat, p.lon);
    if (here < 0) continue;
    const own = reader.isLand(here) ? null : reader.read(here);
    if (own && (mode !== 'shore' || own.zone !== 'none' || fishable(own)))
      return { point: p, movedKm: 0, ground: own };
    // From the shore, a tap on land, beyond the cast or on ground that dries means the water just beside it. The cells
    // of the map are wider than that when it opens, and show the part one can fish.
    if (mode === 'shore') {
      // Whoever taps there stands there: the shore under the tap says how hard the sea hits, and whether it is closed.
      const shore = own ?? nearestCell(reader, p, level, BESIDE_KM, () => true)?.ground;
      const water = shore?.zone === 'none' ? nearestCell(reader, p, level, BESIDE_KM, fishable) : null;
      if (shore && water) {
        const exposure = Math.max(shore.exposure, water.ground.exposure);
        return { ...water, ground: { ...water.ground, exposure } };
      }
    }
    return own
      ? { point: p, movedKm: 0, ground: own }
      : nearestCell(reader, p, level, MAX_MOVE_KM, () => true);
  }
  return { point: p, movedKm: 0, ground: UNKNOWN_GROUND };
}

function provenanceOf(place: Place): PointAnswer['provenance'] {
  const near = nearestPerGroup(place.nodes, place.point);
  const of = (group: ForecastGroup): ModelProvenance | null => {
    const node = near[group];
    const source = node?.sources[group];
    const fetchedAt = node?.tile?.header.groups[group].fetchedAt ?? null;
    if (!source || fetchedAt === null) return null;
    const cell = { lat: source.lat, lon: source.lon };
    return { group, cell, distanceKm: distanceKm(place.point, cell), acrossLand: source.acrossLand, fetchedAt };
  };
  return { ocean: of('ocean'), waves: of('waves'), weather: of('weather') };
} // prettier-ignore

function satelliteOf(place: Place): PointAnswer['satellite'] {
  const oldest = (kind: 'chlorophyll' | 'front') => {
    const dates = place.nodes.flatMap(({ node }) => node.satelliteDates[kind] ?? []);
    return dates.length ? utcMs(Math.min(...dates)) : null;
  };
  return { chlorophyllDate: oldest('chlorophyll'), frontDate: oldest('front') };
}

/** Highest wave of the nodes in use: the one that the limits look at. */
function highestWave(place: Place, t: UtcMs): number | null {
  const waves = place.nodes.flatMap(({ node }) => node.hour(t).waveHeightM ?? []);
  return waves.length ? Math.max(...waves) : null;
}
const outlookOf = (sea: Sea, place: Place, hours: readonly UtcMs[], exposure: number | null): SafetyOutlook =>
  safetyOutlook(
    hours.map((t) => ({ safety: safetyAt(sea, place, t), waveHeightM: highestWave(place, t) })),
    exposure,
  );

/** null when there is no water near the point. */
export async function answerPoint(
  sea: Sea,
  query: ScoreQuery,
  point: LatLon,
  hours: readonly UtcMs[],
  pause: Pause,
): Promise<PointAnswer | null> {
  const found = groundNear(sea, point, query.mode);
  if (!found || hours.length === 0) return null;
  const place = placeAt(sea, found.point, found.ground, query.mode);
  const judged: { readonly hour: PointHour; readonly safety: SafetyResult }[] = [];
  for (const [i, t] of hours.entries()) {
    if (i % HOURS_PER_STEP === HOURS_PER_STEP - 1) await breathe(pause);
    const safety = safetyAt(sea, place, t);
    const nodes = place.nodes.map(({ node, weight }) => ({ weight, hour: node.hour(t) }));
    const hour: PointHour = {
      t,
      // Without any node the tides, sun and moon of the place are still known.
      input: nodes.length ? blendHours(nodes) : bareHour(sea, found.point, t),
      shown: shownAt(place.nodes, place.point, t),
      verdicts: orderSpecies(speciesFor(query, t).map((id) => verdictAt(sea, place, t, id, safety))),
    };
    judged.push({ hour, safety });
  }
  const outlook = safetyOutlook(
    judged.map(({ hour, safety }) => ({ safety, waveHeightM: highestWave(place, hour.t) })),
    place.ground.exposure,
  );
  const best = judged.flatMap(({ hour }) => hour.verdicts.slice(0, 1));
  return {
    point: found.point,
    movedKm: found.movedKm,
    ground: place.ground,
    provenance: provenanceOf(place),
    satellite: satelliteOf(place),
    hours: judged.map((j) => j.hour),
    windows: findWindows(best, outlook, WINDOWS),
    outlook,
    origin: place.nodes.some(({ node }) => node.tile?.header.origin === 'sample') ? 'sample' : 'live',
    validUntil: verdictEnd(sea.now, place.nodes.map((n) => n.node)),
  };
} // prettier-ignore

/** Only what comes from the clock and the tide table. */
function bareHour(sea: Sea, p: LatLon, t: UtcMs) {
  return sea.bareNode(p).hour(t);
}

type Row = {
  readonly id: string;
  readonly score: number;
  readonly distanceKm: number;
  readonly confidence: number;
  readonly index: number;
  readonly t: UtcMs;
  readonly verdict: HourVerdict;
  readonly care: number;
};

/**
 * Ranks the spots with the kernel, each treated as a cell, and asks for the full result of the listed ones only.
 * "Now" compares this hour. "Week" compares the peak of each spot's best window.
 */
export async function answerRank(
  sea: Sea,
  query: ScoreQuery,
  candidates: readonly RankCandidate[],
  period: 'now' | 'week',
  outlookAt: LatLon,
  pause: Pause,
): Promise<Ranking> {
  const { ranking, windows } = scoringConfig();
  const { maxSpots, minSeparationKm } = ranking;
  const first = floorHour(sea.now);
  const week = Array.from({ length: HORIZON_HOURS }, (_, i) => addHours(first, i));
  const here = groundNear(sea, outlookAt);
  // Without a ground tile the exposure is not known, and the strict limits apply.
  const exposure = here && here.ground !== UNKNOWN_GROUND ? here.ground.exposure : null;
  const seaAt = placeAt(sea, here?.point ?? outlookAt, here?.ground ?? UNKNOWN_GROUND, query.mode);
  const outlook = outlookOf(sea, seaAt, week, exposure);

  const places = candidates.map(({ spot, ground }) => ({ point: { lat: spot.lat, lon: spot.lon }, ground }));
  const full = places.map(({ point, ground }) => placeAt(sea, point, ground, query.mode));
  const verdict = (i: number, t: UtcMs, h: LightHour): HourVerdict =>
    verdictAt(sea, full[i]!, t, h.species!, safetyAt(sea, full[i]!, t));

  /** One list of hours per place, from the kernel. */
  const compute = async (which: readonly number[], hours: readonly UtcMs[]) => {
    const n = which.length;
    const cells = cellsOf(sea, query.mode, which.map((i) => places[i]!)); // prettier-ignore
    const light: LightHour[][] = which.map(() => []);
    const reasons: number[][] = which.map(() => []);
    const out = {
      score: new Uint8Array(n), confidence: new Uint8Array(n), flags: new Uint8Array(n), species: new Uint8Array(n),
      reason: new Uint8Array(n),
    } satisfies HourArrays; // prettier-ignore
    for (const [k, t] of hours.entries()) {
      if (k % HOURS_PER_STEP === HOURS_PER_STEP - 1) await breathe(pause);
      computeHour(cells, t, speciesFor(query, t), out);
      for (let j = 0; j < n; j++) {
        const allowed = out.reason[j] === NO_REASON;
        const species = speciesFromIndex(out.species[j]!);
        light[j]!.push({ t, score: allowed ? out.score[j]! : 0, allowed: allowed && species !== null, species });
        reasons[j]!.push(out.reason[j]!);
      }
    }
    return { light, reasons };
  }; // prettier-ignore

  const all = candidates.map((_, i) => i);
  const searched = await compute(all, period === 'now' ? [first] : week);
  const excluded: Partial<Record<BlockReason, number>> = {};
  const exclude = (r: BlockReason) => (excluded[r] = (excluded[r] ?? 0) + 1);
  const rows: Row[] = [];
  for (const i of all) {
    if (i % 50 === 49) await breathe(pause);
    let light = searched.light[i]!;
    let row: Row | null = null;
    while (!row) {
      const t = bestHour(light);
      if (t === null) break;
      const h = light.find((x) => x.t === t)!;
      const v = verdict(i, t, h);
      if (v.recommendation.allowed && v.result.kind === 'scored') {
        const { spot, distanceKm: km } = candidates[i]!;
        row = {
          id: spot.id, score: v.result.score, distanceKm: km, confidence: v.result.confidence.value, index: i,
          care: v.recommendation.safety.level === 'ok' ? 0 : 1, t, verdict: v,
        }; // prettier-ignore
      } else light = light.map((x) => (x.t === t ? { ...x, allowed: false } : x));
    }
    if (row && period === 'week' && row.score < windows.minimumScore) exclude('poorConditions');
    else if (row) rows.push(row);
    else exclude(mainReason(searched.reasons[i]!));
  }

  const { spots, groupSizes } = rankSpots(rows);
  const listed: (typeof spots)[number][] = [];
  for (const s of spots) {
    if (listed.length >= maxSpots) break;
    // "Best places" with 20 of 100 are not. When there is nothing better, the poor ones are shown as they are.
    if (listed.length > 0 && s.score < windows.minimumScore) break;
    const near = listed.some(
      (l) =>
        l.verdict.result.species === s.verdict.result.species &&
        distanceKm(candidates[l.index]!.spot, candidates[s.index]!.spot) < minSeparationKm,
    );
    if (!near) listed.push(s);
  }
  // The list also says when each spot is best, so a ranking of "now" needs the week of those listed.
  const weeks =
    period === 'week'
      ? listed.map((s) => searched.light[s.index]!)
      : (await compute(listed.map((s) => s.index), week)).light; // prettier-ignore
  const ranked = listed.map((s, k): RankedSpot => {
    const light = weeks[k]!;
    return {
      spot: candidates[s.index]!.spot,
      distanceKm: s.distanceKm,
      t: s.t,
      result: s.verdict.result as RankedSpot['result'],
      recommendation: s.verdict.recommendation,
      search: searchWindows(
        light,
        (h) => verdict(s.index, light[h]!.t, light[h]!),
        outlook,
        WINDOWS,
        () => [],
      ),
      tieGroup: s.tieGroup,
    };
  });
  const nodes = [...new Set([...full, seaAt].flatMap((p) => p.nodes.map((n) => n.node)))];
  const report = sea.data.warnings;
  const warnings =
    report?.status === 'available' ? report.warnings : (report?.lastKnown?.warnings ?? []);
  const answer =
    period === 'now'
      ? null
      : homeAnswer({
          ranked,
          groupSizes,
          excluded,
          outlook,
          candidates,
          coastalWarning: warnings.some((w) => w.type === 'coastal' && w.expires > sea.now && w.onset < addHours(first, HORIZON_HOURS)),
          now: sea.now,
        });
  return { ranked, groupSizes, excluded, answer, validUntil: verdictEnd(sea.now, nodes) };
} // prettier-ignore

/** Peak of the best window; in a flat week, or with only poor hours, the best allowed hour. */
function bestHour(light: readonly LightHour[]): UtcMs | null {
  const found = searchRuns(light, 1);
  const run = found && 'runs' in found ? found.runs[0] : undefined;
  const pool = (run ? light.slice(run.from, run.to) : light).filter((h) => h.allowed);
  return pool.length ? pool.reduce((a, b) => (b.score > a.score ? b : a)).t : null;
}

/**
 * Why a spot is out. If the sea allows some hour, the reason is what stops those hours; only when every hour is
 * dangerous or unknown is the reason the sea. The first screen depends on this difference.
 */
function mainReason(reasons: readonly number[]): BlockReason {
  const unsafe = [BLOCK_REASONS.indexOf('danger'), BLOCK_REASONS.indexOf('safetyUnknown')];
  const known = reasons.map((r) => (r === NO_REASON ? BLOCK_REASONS.indexOf('lowConfidence') : r));
  const safe = known.filter((r) => !unsafe.includes(r));
  const count = new Map<number, number>();
  for (const r of safe.length ? safe : known) count.set(r, (count.get(r) ?? 0) + 1);
  const best = [...count].sort((a, b) => b[1] - a[1] || a[0] - b[0])[0]!;
  return BLOCK_REASONS[best[0]]!;
}
