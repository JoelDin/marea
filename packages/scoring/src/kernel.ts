/**
 * The index of many places at one hour. The same arithmetic as scorePlace + recommend, split into parts that
 * change at different rates: `ln S = N / W + ln P` (section 2.4 of docs/ARCHITECTURE.md). It is an optimisation,
 * never a second definition: kernel.test.ts compares the two on random cells. The only approximation is the depth
 * curve, read from a table every 0.1 m.
 */
import { scoringConfig, speciesProfile } from '@marea/config';
import { neededConfidence, warningCounts, warningLevel } from '@marea/safety';
import {
  type FactorId,
  type SpeciesId,
  type UtcMs,
  BLOCK_REASONS,
  FACTOR_IDS,
  HORIZON_HOURS,
  NO_SCORE,
  SAFETY_LEVELS,
  SPECIES_IDS,
  VETO_REASONS,
  windVector,
} from '@marea/shared';
import { type Cells, LAND, speciesCells, warnedCells } from './cells.ts';
import { couldLimit } from './combine.ts';
import { horizonMultiplier } from './confidence.ts';
import { depthFactor, windDirectionPart, windSpeedPart, worstCase } from './factors.ts';
import { seasonAt } from './place.ts';
import { HIGHEST_TIDE_M, MAYBE_DRY_M, nodeFactors, withoutSwell } from './scorePlace.ts';
import { type SafetyClass, hoursFrom } from './sea.ts';

export interface HourArrays {
  readonly score: Uint8Array;
  readonly confidence: Uint8Array;
  readonly flags: Uint8Array;
  /** Index into SPECIES_IDS; NO_SPECIES where there is none. */
  readonly species: Uint8Array | null;
  /** First block reason, as an index into BLOCK_REASONS; NO_REASON when allowed. */
  readonly reason?: Uint8Array;
}
export const NO_SPECIES = 255;
export const NO_REASON = 255;

const DRY = VETO_REASONS.indexOf('dryNow') + 1;
const TOO_DEEP = VETO_REASONS.indexOf('tooDeep') + 1;
const level = (l: (typeof SAFETY_LEVELS)[number]) => SAFETY_LEVELS.indexOf(l);
const [CAUTION, UNKNOWN, DANGER] = [level('caution'), level('unknown'), level('danger')];
const reason = (r: (typeof BLOCK_REASONS)[number]) => BLOCK_REASONS.indexOf(r);
const R = {
  danger: reason('danger'), safetyUnknown: reason('safetyUnknown'), past: reason('past'),
  forecastExpired: reason('forecastExpired'), beyondHorizon: reason('beyondHorizon'), vetoed: reason('vetoed'),
  closedSeason: reason('closedSeason'), maybeClosedSeason: reason('maybeClosedSeason'),
  nightFromBoat: reason('nightFromBoat'), outOfReach: reason('outOfReach'),
  missingKeyInput: reason('missingKeyInput'), lowConfidence: reason('lowConfidence'),
} as const; // prettier-ignore

/** Weighted logarithm of the depth factor and its limiter, every 0.1 m from 0 to where the curve ends. */
interface DepthTable {
  readonly log: Float64Array;
  readonly limit: Float64Array;
}
function readTable(values: Float64Array, step: number): number {
  const last = values.length - 1;
  if (step >= last) return values[last]!;
  const a = Math.floor(step);
  return values[a]! + (values[a + 1]! - values[a]!) * (step - a);
}
const depthTables = new Map<SpeciesId, DepthTable>();
function depthTable(id: SpeciesId): DepthTable {
  const have = depthTables.get(id);
  if (have) return have;
  const config = scoringConfig();
  const profile = speciesProfile(id);
  const end = profile.depthM.total.value[1];
  // The curve is flat from three times the useful depth on.
  const steps = Math.ceil(Math.min(end, 3.1 * profile.depthM.anglerUseful.value[1]) * 10) + 2;
  const limits = config.limiter.factors.includes('depth');
  const table = { log: new Float64Array(steps), limit: new Float64Array(steps) };
  for (let i = 0; i < steps; i++) {
    const f = Math.max(depthFactor(profile, i / 10)!, config.factorFloor);
    table.log[i] = profile.weights.value.depth * Math.log(f);
    table.limit[i] = limits ? Math.min(0, Math.log(f / config.limiter.threshold)) : 0;
  }
  depthTables.set(id, table);
  return table;
}

/** Sums over the node factors, per node, and one bit per factor that is missing and could be a bad one. */
function nodeSums(cells: Cells, id: SpeciesId, t: UtcMs, sheltered: boolean) {
  const config = scoringConfig();
  const profile = speciesProfile(id);
  const { threshold, factors: limiting } = config.limiter;
  const n = cells.nodes.length;
  const out = {
    log: new Float64Array(n),
    weight: new Float64Array(n),
    /** Of `log`: what is known, and what is missing at its worst. */
    total: new Float64Array(n),
    limit: new Float64Array(n),
    unknown: new Uint16Array(n),
  };
  cells.nodes.forEach((node, k) => {
    const all = nodeFactors(profile, node.hour(t));
    const factors = sheltered ? withoutSwell(all) : all;
    let limit = 0;
    for (const [f, raw] of Object.entries(factors) as [FactorId, number | null][]) {
      if (raw === null) {
        if (couldLimit(profile, f, config)) out.unknown[k]! |= 1 << FACTOR_IDS.indexOf(f);
        const worst = worstCase(profile, f, config);
        if (worst !== null) {
          out.log[k]! += profile.weights.value[f] * Math.log(Math.max(worst, config.factorFloor));
          out.total[k]! += profile.weights.value[f];
        }
        continue;
      }
      const v = Math.max(raw, config.factorFloor);
      out.log[k]! += profile.weights.value[f] * Math.log(v);
      out.weight[k]! += profile.weights.value[f];
      out.total[k]! += profile.weights.value[f];
      if (limiting.includes(f)) limit = Math.min(limit, Math.log(v / threshold));
    }
    out.limit[k] = limit;
  });
  return out;
}

function bitCount(v: number): number {
  let n = 0;
  for (; v; v &= v - 1) n++;
  return n;
}

/**
 * Fills the arrays for one hour. `list` are the species to judge, in order (speciesFor); an empty one gives an
 * index of 0 that is never recommended.
 */
export function computeHour(cells: Cells, t: UtcMs, list: readonly SpeciesId[], out: HourArrays): void {
  const config = scoringConfig();
  const { sea, count, nodeIndex, nodeWeight } = cells;
  const nodes = cells.nodes;
  const boat = cells.mode === 'boat';

  // ---- per node
  const n = nodes.length;
  const wind = { u: new Float64Array(n), v: new Float64Array(n), has: new Uint8Array(n) };
  const tide = { h: new Float64Array(n), has: new Uint8Array(n) };
  const sunUp = new Uint8Array(n);
  /** Safety level by class of shore. Boats have one. */
  const danger = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)] as const;
  const classes: readonly SafetyClass[] = boat
    ? ['boat', 'boat', 'boat']
    : ['shoreSheltered', 'shore', 'shoreExposed'];
  nodes.forEach((node, k) => {
    const h = node.hour(t);
    if (h.windMs !== null && h.windFrom !== null) {
      const w = windVector(h.windMs, h.windFrom);
      wind.u[k] = w.u;
      wind.v[k] = w.v;
      wind.has[k] = 1;
    }
    if (h.tide) {
      tide.has[k] = 1;
      tide.h[k] = h.tide.level.datum === 'lat' ? h.tide.level.height : 0;
    }
    if (boat) sunUp[k] = node.sunUp(t) ? 1 : 0;
    classes.forEach((c, i) => (danger[i]![k] = level(node.safety(t, c).level)));
  });
  const report = sea.data.warnings;
  const warnings = (report?.status === 'available' ? report.warnings : (report?.lastKnown?.warnings ?? []))
    .filter((w) => warningCounts(w, t))
    .map((w) => ({ level: level(warningLevel(w)), mask: warnedCells(cells, w) }));

  // ---- per species
  const anySheltered = !boat && cells.exposed.some((c, i) => c === 0 && cells.firstVeto[i] !== LAND);
  const horizon = hoursFrom(t, sea.now);
  const judged = list.map((id) => {
    const profile = speciesProfile(id);
    const season = seasonAt(id, t).state;
    const w = profile.wind.value;
    return {
      index: SPECIES_IDS.indexOf(id),
      ground: speciesCells(cells, id),
      sums: nodeSums(cells, id, t, false),
      shelteredSums: anySheltered ? nodeSums(cells, id, t, true) : null,
      depth: depthTable(id),
      depthWeight: profile.weights.value.depth,
      windWeight: profile.weights.value.wind,
      noWind: Math.log(Math.max(worstCase(profile, 'wind', config) ?? 1, config.factorFloor)),
      calmTo: w.idealMaxMs,
      profile,
      confidence: 100 * config.confidence.profile[profile.profileConfidence] * horizonMultiplier(horizon, config),
      season: season === 'closed' ? R.closedSeason : season === 'maybeClosed' ? R.maybeClosedSeason : NO_REASON,
    };
  }); // prettier-ignore
  const timeBlock = horizon < 0 ? R.past : NO_REASON;
  const lateBlock = horizon >= HORIZON_HOURS ? R.beyondHorizon : NO_REASON;
  const { factorFloor } = config;
  const { unknownLimitMultiplier, approximateTideMultiplier } = config.confidence;

  const [neededCalm, neededWithCare] = [neededConfidence('ok'), neededConfidence('caution')];

  // ---- per cell
  for (let i = 0; i < count; i++) {
    const first = cells.firstVeto[i]!;
    if (first === LAND) {
      out.score[i] = NO_SCORE;
      out.confidence[i] = 0;
      out.flags[i] = LAND | 128;
      if (out.species) out.species[i] = NO_SPECIES;
      if (out.reason) out.reason[i] = R.vetoed;
      continue;
    }
    const at = i * 4;
    const byNode = danger[cells.exposed[i]!]!;
    const sheltered = !boat && cells.exposed[i] === 0;
    let u = 0;
    let v = 0;
    let windShare = 0;
    let height = 0;
    let tideShare = 0;
    let safety = 0;
    let used = 0;
    let tideMissing = false;
    for (let j = at; j < at + 4; j++) {
      const b = nodeWeight[j]!;
      if (b <= 0) continue;
      used++;
      const k = nodeIndex[j]!;
      if (wind.has[k]) {
        u += b * wind.u[k]!;
        v += b * wind.v[k]!;
        windShare += b;
      }
      if (tide.has[k]) {
        height += b * tide.h[k]!;
        tideShare += b;
      } else tideMissing = true;
      if (byNode[k]! > safety) safety = byNode[k]!;
    }
    if (used === 0) safety = UNKNOWN;
    for (const w of warnings) if (w.level > safety && (w.mask === null || w.mask[i])) safety = w.level;
    const needed = safety === CAUTION ? neededWithCare : neededCalm;
    if (tideShare > 0) height /= tideShare;
    const depth = cells.depth[i]!;
    const now = depth + height;
    const outOfReach = cells.outOfReach[i]!;

    // Blocks that do not depend on the species, in the order of BLOCK_REASONS.
    const before =
      safety === DANGER ? R.danger
      : safety === UNKNOWN ? R.safetyUnknown
      : timeBlock !== NO_REASON ? timeBlock
      : cells.expired[i] ? R.forecastExpired
      : lateBlock; // prettier-ignore
    const after =
      boat && (cells.mainNode[i]! < 0 || !sunUp[cells.mainNode[i]!]) ? R.nightFromBoat
      : outOfReach ? R.outOfReach
      : NO_REASON; // prettier-ignore

    let speed = 0;
    let onshore: number | null = null;
    if (windShare > 0) {
      u /= windShare;
      v /= windShare;
      speed = Math.sqrt(u * u + v * v);
      const su = cells.shoreU[i]!;
      const sv = cells.shoreV[i]!;
      if ((su !== 0 || sv !== 0) && speed >= 1e-9) {
        onshore = Math.min(1, Math.max(-1, (u * su + v * sv) / speed));
      }
    }
    const step = now * 10;
    const maybeDry = tideMissing && depth <= MAYBE_DRY_M ? 1 : 0;

    let bestRank = -1;
    let bestScore = 0;
    let bestConfidence = 0;
    let bestVeto = 0;
    let bestSpecies = NO_SPECIES;
    let bestReason = R.vetoed;
    for (const s of judged) {
      const g = s.ground;
      const veto = first || g.closed[i] || (now <= 0 ? DRY : g.tooDeep[i] ? TOO_DEEP : cells.lastVeto[i]!);
      let score = 0;
      let confidence = 0;
      let unknown = 0;
      if (veto === 0) {
        const { log, weight, total: weighed, limit, unknown: gaps } = (sheltered ? s.shelteredSums : null) ?? s.sums;
        let sum = g.log[i]!;
        let present = g.weight[i]!;
        let total = g.total[i]!;
        let nodeLimit = 0;
        let mask = 0;
        for (let j = at; j < at + 4; j++) {
          const b = nodeWeight[j]!;
          if (b <= 0) continue;
          const k = nodeIndex[j]!;
          sum += b * log[k]!;
          present += b * weight[k]!;
          total += b * weighed[k]!;
          nodeLimit += b * limit[k]!;
          mask |= gaps[k]!;
        }
        const table = s.depth;
        let depthLog = readTable(table.log, step);
        let depthLimit = readTable(table.limit, step);
        if (tideMissing) {
          const high = (depth + HIGHEST_TIDE_M) * 10;
          depthLog = Math.min(depthLog, readTable(table.log, high));
          depthLimit = Math.min(depthLimit, readTable(table.limit, high));
        }
        sum += depthLog;
        present += s.depthWeight;
        total += s.depthWeight + s.windWeight;
        if (windShare > 0) {
          const f = (speed <= s.calmTo ? 1 : windSpeedPart(s.profile, speed)) * windDirectionPart(s.profile, onshore);
          if (f < 1) sum += s.windWeight * Math.log(f > factorFloor ? f : factorFloor);
          present += s.windWeight;
        } else sum += s.windWeight * s.noWind;
        score = Math.round(100 * Math.exp(sum / total + Math.min(nodeLimit, depthLimit, g.limit[i]!)));
        unknown = bitCount(mask) + g.unknown[i]! + maybeDry;
        confidence = s.confidence * cells.confidence[i]! * Math.min(1, present);
        if (tideMissing && cells.portTide[i]) confidence *= approximateTideMultiplier;
        for (let q = 0; q < unknown; q++) confidence *= unknownLimitMultiplier;
        confidence = Math.round(confidence);
      }
      const block =
        before !== NO_REASON ? before
        : veto !== 0 ? R.vetoed
        : s.season !== NO_REASON ? s.season
        : after !== NO_REASON ? after
        : unknown > 0 ? R.missingKeyInput
        : confidence < needed ? R.lowConfidence
        : NO_REASON; // prettier-ignore
      // The order of orderSpecies: allowed, then complete, then the index; ties keep the order of the list.
      const rank = (block === NO_REASON ? 400 : 0) + (veto === 0 && unknown === 0 ? 200 : 0) + score;
      if (rank > bestRank) {
        bestRank = rank;
        bestScore = score;
        bestConfidence = confidence;
        bestVeto = veto;
        bestSpecies = s.index;
        bestReason = block;
      }
    }
    if (judged.length === 0) {
      // No species left by season and method: what the place itself forbids is still said.
      bestVeto = first || (now <= 0 ? DRY : cells.lastVeto[i]!);
      bestReason = before !== NO_REASON ? before : bestVeto ? R.vetoed : R.closedSeason;
    }
    out.score[i] = bestVeto ? NO_SCORE : bestScore;
    out.confidence[i] = bestConfidence;
    // The levels of SAFETY_LEVELS fit in the two bits of packFlags.
    out.flags[i] =
      bestVeto | (safety << 4) | (outOfReach && !bestVeto ? 64 : 0) | (bestReason === NO_REASON ? 0 : 128);
    if (out.species) out.species[i] = bestSpecies;
    if (out.reason) out.reason[i] = bestReason;
  }
} // prettier-ignore
/** Levels the kernel compares as numbers must keep this order. */
if (!(CAUTION < UNKNOWN && UNKNOWN < DANGER)) throw new Error('SAFETY_LEVELS changed order');
