/** Everything about a set of places that does not change with the hour, in flat arrays for the kernel. */
import { safetyConfig, scoringConfig, speciesProfile } from '@marea/config';
import { insidePolygon } from '@marea/safety';
import {
  type FishingMode,
  type GroundInput,
  type LatLon,
  type OfficialWarning,
  type ScoreGrid,
  type SpeciesId,
  type VetoReason,
  VETO_REASONS,
  mercatorX,
  mercatorY,
  type SpotWithGround,
  inverseMercatorY,
} from '@marea/shared';
import { couldLimit } from './combine.ts';
import { placeMultipliers } from './confidence.ts';
import { SHAPE, seabedFactor, structureFactor, structureGrade, worstCase } from './factors.ts';
import { qualityOf } from './place.ts';
import { firstVeto, isOutOfReach, lastVeto } from './scorePlace.ts';
import { GroundReader, type Sea, type SeaNode, UNKNOWN_GROUND } from './sea.ts';
import { withZone } from './zones.ts';

const RAD = Math.PI / 180;
const vetoCode = (v: VetoReason | null): number => (v === null ? 0 : VETO_REASONS.indexOf(v) + 1);
export const LAND = vetoCode('land');
export const NO_DEPTH_VETO = vetoCode('noDepth');

/** What one species makes of the ground of every cell. */
export interface SpeciesCells {
  /** Weighted logarithms of structure and seabed, and the weight of those known. */
  readonly log: Float64Array;
  readonly weight: Float64Array;
  /** The same, with what is missing counted at its worst. */
  readonly total: Float64Array;
  /** Logarithm of the seabed over the threshold when it limits, else 0. */
  readonly limit: Float64Array;
  /** Code of the veto of a zone closed for this species only; 0 = none. */
  readonly closed: Uint8Array;
  readonly tooDeep: Uint8Array;
  /** 1 where the seabed is unknown and could rule this species out. */
  readonly unknown: Uint8Array;
}

export interface Cells {
  readonly count: number;
  readonly mode: FishingMode;
  readonly sea: Sea;
  /** The place that stands for each cell: a real ground cell, never an average of several. */
  readonly lat: Float64Array;
  readonly lon: Float64Array;
  readonly nodes: readonly SeaNode[];
  /** Four per cell; weight 0 = not used. */
  readonly nodeIndex: Int32Array;
  readonly nodeWeight: Float64Array;
  readonly mainNode: Int32Array;
  /** Codes of `packFlags`: the reasons reported before and after "dry now" and "too deep". */
  readonly firstVeto: Uint8Array;
  readonly lastVeto: Uint8Array;
  /** NaN = unknown. */
  readonly depth: Float64Array;
  /** Unit vector to land, 0 0 where the direction of the wind does not matter. */
  readonly shoreU: Float64Array;
  readonly shoreV: Float64Array;
  /** 0 sheltered, 1 shore, 2 exposed: the position in the safety classes of the kernel. */
  readonly exposed: Uint8Array;
  /** 1 where the tide comes from the table of a port, so an hour without it is a gap. */
  readonly portTide: Uint8Array;
  readonly outOfReach: Uint8Array;
  readonly expired: Uint8Array;
  /** Confidence of everything that stays the same all week. */
  readonly confidence: Float64Array;
  readonly strengths: (ReturnType<typeof structureGrade> | null)[];
  readonly seabed: GroundInput['seabed'][];
  readonly speciesZone: readonly GroundInput['speciesZone'][];
  readonly species: Map<SpeciesId, SpeciesCells>;
  readonly warned: Map<string, Uint8Array>;
  /** Some tile of the view had not arrived. */
  readonly partial: boolean;
}

/** `at(i)` gives the place of cell i, or null for land. */
function prepare(
  sea: Sea,
  mode: FishingMode,
  count: number,
  at: (i: number) => { readonly lat: number; readonly lon: number; readonly ground: GroundInput } | null,
  groundMissing: () => boolean,
): Cells {
  const config = scoringConfig();
  const { exposedAbove, shelteredUpTo } = safetyConfig();
  const nodes: SeaNode[] = [];
  const known = new Map<SeaNode, number>();
  const f64 = (n = count) => new Float64Array(n);
  const u8 = () => new Uint8Array(count);
  const depths = f64().fill(NaN);
  const c = {
    lat: f64(), lon: f64(), nodeIndex: new Int32Array(count * 4), nodeWeight: f64(count * 4),
    mainNode: new Int32Array(count).fill(-1), firstVeto: u8(), lastVeto: u8(), shoreU: f64(), shoreV: f64(),
    exposed: u8(), portTide: u8(), outOfReach: u8(), expired: u8(), confidence: f64(),
  }; // prettier-ignore
  const strengths: Cells['strengths'] = new Array<Cells['strengths'][number]>(count).fill(null);
  const seabed = new Array<GroundInput['seabed']>(count).fill('unknown');
  const speciesZone = new Array<GroundInput['speciesZone']>(count).fill(undefined);
  for (let i = 0; i < count; i++) {
    const place = at(i);
    if (!place) {
      c.firstVeto[i] = LAND;
      continue;
    }
    const { lat, lon, ground: g } = place;
    c.lat[i] = lat;
    c.lon[i] = lon;
    c.firstVeto[i] = vetoCode(firstVeto(g));
    if (c.firstVeto[i] === LAND) continue;
    const uses = sea.nodesAt(place);
    let main = 0;
    uses.forEach(({ node, weight }, k) => {
      let index = known.get(node);
      if (index === undefined) {
        known.set(node, (index = nodes.length));
        nodes.push(node);
      }
      c.nodeIndex[i * 4 + k] = index;
      c.nodeWeight[i * 4 + k] = weight;
      if (weight > main) {
        main = weight;
        c.mainNode[i] = index;
      }
      if (node.expired) c.expired[i] = 1;
    });
    c.lastVeto[i] = vetoCode(lastVeto(g, uses.length > 0, config));
    if (g.depth !== null) depths[i] = g.depth;
    if (g.toShore !== null && g.shoreDistanceM <= SHAPE.wind.directionWithinM) {
      c.shoreU[i] = Math.sin(g.toShore * RAD);
      c.shoreV[i] = Math.cos(g.toShore * RAD);
    }
    c.exposed[i] = g.exposure > exposedAbove ? 2 : g.exposure > shelteredUpTo ? 1 : 0;
    c.outOfReach[i] = isOutOfReach(g, mode, config) ? 1 : 0;
    let confidence = 1;
    const quality = qualityOf(uses, lat, lon);
    c.portTide[i] = quality.tideSource === 'port' ? 1 : 0;
    for (const m of Object.values(placeMultipliers(g, quality, config))) confidence *= m;
    c.confidence[i] = confidence;
    strengths[i] = structureGrade(g);
    seabed[i] = g.seabed;
    speciesZone[i] = g.speciesZone;
  }
  return {
    ...c,
    count,
    mode,
    sea,
    nodes,
    depth: depths,
    strengths,
    seabed,
    speciesZone,
    species: new Map(),
    warned: new Map(),
    partial: groundMissing() || nodes.some((n) => n.tile === null),
  };
} // prettier-ignore

/** Places given one by one, for the ranking. */
export function cellsOf(
  sea: Sea,
  mode: FishingMode,
  places: readonly { readonly point: LatLon; readonly ground: GroundInput }[],
): Cells {
  return prepare(
    sea,
    mode,
    places.length,
    (i) => {
      const { point, ground } = places[i]!;
      return { lat: point.lat, lon: point.lon, ground: withZone(ground, point, mode) };
    },
    () => false,
  );
}

/** Below this k a score cell covers several ground cells, so four more points inside it are looked at. */
const SINGLE_SAMPLE_K = 18;

/**
 * One real ground cell stands for each square of the map. In order: a closed zone, its margin, water within
 * casting range (shore mode), the centre, or else the sample of middle depth. An average of unlike cells would
 * describe a place that does not exist, and could hide a closed zone. The cell of a known spot is that spot.
 */
export function gridCells(
  sea: Sea,
  mode: FishingMode,
  grid: ScoreGrid,
  level: 0 | 1,
  spots: readonly SpotWithGround[] = [],
): Cells {
  const reader = new GroundReader(sea.data, level);
  const reachM = scoringConfig().shoreReachM;
  const n = 2 ** grid.k;
  const offsets = grid.k >= SINGLE_SAMPLE_K ? [0.5] : [0.5, 0.25, 0.75];
  const lats = Array.from({ length: grid.rows }, (_, row) =>
    offsets.map((o) => inverseMercatorY((grid.y0 + row + o) / n)),
  );
  const lons = Array.from({ length: grid.cols }, (_, col) =>
    offsets.map((o) => ((grid.x0 + col + o) / n) * 360 - 180),
  );
  // Centre first, then the four inner points.
  const samples: readonly (readonly [number, number])[] =
    offsets.length === 1 ? [[0, 0]] : [[0, 0], [1, 1], [1, 2], [2, 1], [2, 2]]; // prettier-ignore
  const known = new Map<number, SpotWithGround>();
  for (const s of spots) {
    const col = Math.floor(mercatorX(s.spot.lon) * n) - grid.x0;
    const row = Math.floor(mercatorY(s.spot.lat) * n) - grid.y0;
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) continue;
    const i = row * grid.cols + col;
    if (!known.has(i)) known.set(i, s);
  }
  const at = (i: number) => {
    const sampled = sample(i);
    const own = known.get(i);
    // Never over a closed zone in the same cell.
    if (!own || (sampled && sampled.ground.zone !== 'none')) return sampled;
    const point = { lat: own.spot.lat, lon: own.spot.lon };
    return { ...point, ground: withZone(own.ground, point, mode) };
  };
  const sample = (i: number) => {
    const row = Math.floor(i / grid.cols);
    const col = i - row * grid.cols;
    const water: { lat: number; lon: number; ground: GroundInput; centre: boolean }[] = [];
    let missing: { lat: number; lon: number; ground: GroundInput } | null = null;
    for (const [a, b] of samples) {
      const lat = lats[row]![a]!;
      const lon = lons[col]![b]!;
      const cell = reader.seek(lat, lon);
      if (cell < 0) {
        missing ??= { lat, lon, ground: UNKNOWN_GROUND };
        continue;
      }
      if (reader.isLand(cell)) continue;
      const point = { lat, lon };
      water.push({ ...point, ground: withZone(reader.read(cell), point, mode), centre: a === 0 });
    }
    if (water.length === 0) return missing;
    const closed =
      water.find((w) => w.ground.zone === 'closed') ?? water.find((w) => w.ground.zone === 'margin');
    if (closed) return closed;
    if (water.length === 1) return water[0]!;
    const near = mode === 'shore' ? water.filter((w) => w.ground.shoreDistanceM <= reachM) : [];
    const pool = near.length ? near : water;
    const centre = pool.find((w) => w.centre);
    if (centre) return centre;
    pool.sort((a, b) => (a.ground.depth ?? Infinity) - (b.ground.depth ?? Infinity));
    return pool[pool.length >> 1]!;
  };
  return prepare(sea, mode, grid.cols * grid.rows, at, () => reader.missingTiles);
}

export function speciesCells(cells: Cells, id: SpeciesId): SpeciesCells {
  const have = cells.species.get(id);
  if (have) return have;
  const config = scoringConfig();
  const { threshold, factors } = config.limiter;
  // The kernel splits the index in parts that change at different rates; these two cannot limit in that split.
  if (factors.includes('structure') || factors.includes('wind')) {
    throw new Error('scoring.json: structure and wind cannot be limiting factors');
  }
  const profile = speciesProfile(id);
  const weights = profile.weights.value;
  const deepest = profile.depthM.total.value[1];
  const seabedLimits = factors.includes('seabed');
  const doubt = couldLimit(profile, 'seabed', config);
  const n = cells.count;
  const out: SpeciesCells = {
    log: new Float64Array(n),
    weight: new Float64Array(n),
    total: new Float64Array(n),
    limit: new Float64Array(n),
    closed: new Uint8Array(n),
    tooDeep: new Uint8Array(n),
    unknown: new Uint8Array(n),
  };
  const perClass = new Map<GroundInput['seabed'], number | null>();
  const floor = (v: number) => Math.max(v, config.factorFloor);
  const worstLog = (f: 'structure' | 'seabed') => Math.log(floor(worstCase(profile, f, config) ?? 1));
  for (let i = 0; i < n; i++) {
    const strength = cells.strengths[i];
    if (!strength) continue;
    const structure = structureFactor(profile, strength);
    if (structure !== null) {
      out.log[i]! += weights.structure * Math.log(floor(structure));
      out.weight[i]! += weights.structure;
    } else out.log[i]! += weights.structure * worstLog('structure');
    out.total[i]! += weights.structure;
    const kind = cells.seabed[i]!;
    let bed = perClass.get(kind);
    if (bed === undefined) perClass.set(kind, (bed = seabedFactor(profile, kind)));
    if (bed === null) {
      out.unknown[i] = doubt ? 1 : 0;
      if (!doubt) {
        out.log[i]! += weights.seabed * worstLog('seabed');
        out.total[i]! += weights.seabed;
      }
    } else {
      out.total[i]! += weights.seabed;
      out.log[i]! += weights.seabed * Math.log(floor(bed));
      out.weight[i]! += weights.seabed;
      if (seabedLimits) out.limit[i] = Math.min(0, Math.log(floor(bed) / threshold));
    }
    const zone = cells.speciesZone[i]?.[id];
    if (zone) out.closed[i] = vetoCode(zone === 'closed' ? 'closedZone' : 'closedZoneMargin');
    // As isTooDeep; an unknown depth (NaN) is never deeper.
    out.tooDeep[i] = cells.depth[i]! > deepest ? 1 : 0;
  }
  cells.species.set(id, out);
  return out;
}

/** Cells that a warning covers; the time is checked by the caller. null = all of them. */
export function warnedCells(cells: Cells, w: OfficialWarning): Uint8Array | null {
  if (w.polygon === null) return null;
  let mask = cells.warned.get(w.id);
  if (!mask) {
    mask = new Uint8Array(cells.count);
    for (let i = 0; i < cells.count; i++) {
      if (cells.firstVeto[i] !== LAND) {
        mask[i] = insidePolygon({ lat: cells.lat[i]!, lon: cells.lon[i]! }, w.polygon) ? 1 : 0;
      }
    }
    cells.warned.set(w.id, mask);
  }
  return mask;
}
