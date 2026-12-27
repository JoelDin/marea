import {
  type CoastHeader,
  type CoastTile,
  COAST_LAYERS,
  GROUND_CELLS,
  GROUND_STATE,
  GROUND_TILE_SIZE,
  type GroundTileId,
  NO_BEARING,
  SEABED_CLASSES,
  SEAFLOOR_LAYERS,
  type SeafloorHeader,
  type SeafloorTile,
  encodeDepth,
  packState,
} from '@marea/shared';
import { distanceTo } from './distance.ts';
import { type Elevation } from './elevation.ts';
import { isSeabed, relief, slopeDegrees } from './relief.ts';
import { exposure, headlandStrength, shoreBearing } from './shore.ts';
import { type Window, tileWindow } from './window.ts';

/** From EMODnet or GEBCO only. */
export interface SeafloorFields {
  readonly elevation: Elevation;
  readonly slope: Float32Array;
  readonly reliefNear: Float32Array;
  readonly reliefWide: Float32Array;
  readonly seabed: Uint8Array;
}
/** Everything that depends on the coastline. */
export interface CoastFields {
  readonly ground: Uint8Array;
  readonly zone: Uint8Array;
  readonly shoreDistance: Float32Array;
  /** NaN = none. */
  readonly shoreBearing: Float32Array;
  readonly exposure: Float32Array;
  readonly headland: Float32Array;
}

/** Cells to each side for "about 300 m" and "about 1 km". Level 1 cells are 460 m, so one is the least possible. */
const RELIEF_RADII = { 0: { near: 3, wide: 10 }, 1: { near: 1, wide: 3 } } as const;

export function seafloorFields(elevation: Elevation, seabed: Uint8Array, w: Window): SeafloorFields {
  const r = RELIEF_RADII[w.level];
  return {
    elevation,
    slope: slopeDegrees(elevation, w),
    reliefNear: relief(elevation, w, r.near),
    reliefWide: relief(elevation, w, r.wide),
    seabed,
  };
}

export function coastFields(
  land: Uint8Array,
  zone: Uint8Array,
  elevation: Elevation,
  w: Window,
): CoastFields {
  const shore = distanceTo(land, w);
  return {
    ground: land.map((dry, p) =>
      dry ? GROUND_STATE.land : elevation[p]! >= 0 ? GROUND_STATE.drying : GROUND_STATE.sea,
    ),
    zone,
    shoreDistance: shore.distance,
    shoreBearing: shoreBearing(land, shore, w),
    exposure: exposure(land, shore, w),
    headland: headlandStrength(land, shore, w),
  };
}

const FACTOR = 4;
/** Level 1 window that covers a level 0 window whose edges are whole level 1 cells. */
export function coarseWindow(w: Window): Window {
  if (w.level !== 0 || [w.row0, w.col0, w.rows, w.cols].some((v) => v % FACTOR !== 0)) {
    throw new RangeError('window does not line up with level 1');
  }
  return {
    level: 1,
    row0: w.row0 / FACTOR,
    col0: w.col0 / FACTOR,
    rows: w.rows / FACTOR,
    cols: w.cols / FACTOR,
  };
}
function eachBlock(w: Window, coarse: Window, visit: (out: number, cells: readonly number[]) => void): void {
  const cells = new Array<number>(FACTOR * FACTOR);
  for (let j = 0; j < coarse.rows; j++) {
    for (let i = 0; i < coarse.cols; i++) {
      for (let k = 0; k < cells.length; k++) {
        cells[k] = (j * FACTOR + (k >> 2)) * w.cols + i * FACTOR + (k & 3);
      }
      visit(j * coarse.cols + i, cells);
    }
  }
}
const mean = (values: Float32Array, cells: readonly number[]) =>
  cells.reduce((s, p) => s + values[p]!, 0) / cells.length;

/** Level 1 from level 0: median depth, mean slope and relief, commonest seabed. Uses the depth grid only. */
export function coarsenSeafloor(f: SeafloorFields, w: Window): SeafloorFields {
  const c = coarseWindow(w);
  const n = c.rows * c.cols;
  const out = {
    elevation: new Float32Array(n),
    slope: new Float32Array(n),
    reliefNear: new Float32Array(n),
    reliefWide: new Float32Array(n),
    seabed: new Uint8Array(n),
  };
  const votes = new Uint8Array(SEABED_CLASSES.length);
  eachBlock(w, c, (q, all) => {
    const wet = all.filter((p) => isSeabed(f.elevation, p));
    const cells = wet.length >= 4 ? wet : all;
    const sorted = cells.map((p) => f.elevation[p]!).sort((a, b) => a - b);
    out.elevation[q] = sorted[sorted.length >> 1]!;
    out.slope[q] = mean(f.slope, cells);
    out.reliefNear[q] = mean(f.reliefNear, cells);
    out.reliefWide[q] = mean(f.reliefWide, cells);
    votes.fill(0);
    let best = 0;
    for (const p of cells) {
      const v = f.seabed[p]!;
      votes[v]!++;
      if (v !== 0 && (best === 0 || votes[v]! > votes[best]!)) best = v;
    }
    out.seabed[q] = best;
  });
  return out;
}

/** A level 1 cell is water when at least 6 of its 16 parts are; the strictest zone of its water wins. */
const WET_PARTS = 6;
export function coarsenCoast(f: CoastFields, w: Window): CoastFields {
  const c = coarseWindow(w);
  const n = c.rows * c.cols;
  const out = {
    ground: new Uint8Array(n),
    zone: new Uint8Array(n),
    shoreDistance: new Float32Array(n),
    shoreBearing: new Float32Array(n).fill(NaN),
    exposure: new Float32Array(n),
    headland: new Float32Array(n),
  };
  eachBlock(w, c, (q, all) => {
    const wet = all.filter((p) => f.ground[p] !== GROUND_STATE.land);
    if (wet.length < WET_PARTS) return;
    const sea = wet.filter((p) => f.ground[p] === GROUND_STATE.sea).length;
    out.ground[q] = sea * 2 >= wet.length ? GROUND_STATE.sea : GROUND_STATE.drying;
    out.zone[q] = Math.max(...wet.map((p) => f.zone[p]!));
    out.shoreDistance[q] = mean(f.shoreDistance, wet);
    out.exposure[q] = mean(f.exposure, wet);
    out.headland[q] = mean(f.headland, wet);
    let u = 0;
    let v = 0;
    for (const p of wet) {
      const a = (f.shoreBearing[p]! * Math.PI) / 180;
      u += Math.sin(a);
      v += Math.cos(a);
    }
    if (Math.hypot(u, v) > 0.01) out.shoreBearing[q] = ((Math.atan2(u, v) * 180) / Math.PI + 360) % 360;
  });
  return out;
}

const store = (value: number, { step, offset }: { step: number; offset: number }, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Math.round((value - offset) / step)));

/** Ground this high above the lowest tide never floods here; cutting it makes the files a third smaller. */
const HIGHEST_KEPT_M = 10;

function cut<T extends Uint8Array | Int8Array | Uint16Array>(
  out: T,
  w: Window,
  tile: Window,
  value: (p: number) => number,
): T {
  const down = tile.row0 - w.row0;
  const right = tile.col0 - w.col0;
  if (
    tile.level !== w.level ||
    down < 0 ||
    right < 0 ||
    down + tile.rows > w.rows ||
    right + tile.cols > w.cols
  ) {
    throw new RangeError('tile is not inside the window');
  }
  for (let k = 0; k < GROUND_CELLS; k++) {
    const row = Math.floor(k / GROUND_TILE_SIZE) + down;
    out[k] = value(row * w.cols + (k % GROUND_TILE_SIZE) + right);
  }
  return out;
}

export function seafloorTile(
  f: SeafloorFields,
  w: Window,
  id: GroundTileId,
  header: Omit<SeafloorHeader, 'kind' | 'id'>,
): SeafloorTile {
  const t = tileWindow(id);
  const u8 = () => new Uint8Array(GROUND_CELLS);
  const i8 = () => new Int8Array(GROUND_CELLS);
  return {
    header: { kind: 'seafloor', id, ...header },
    depth: cut(new Uint16Array(GROUND_CELLS), w, t, (p) =>
      encodeDepth(-Math.min(HIGHEST_KEPT_M, f.elevation[p]!)),
    ),
    slope: cut(u8(), w, t, (p) => store(f.slope[p]!, SEAFLOOR_LAYERS.slope, 0, 255)),
    reliefNear: cut(i8(), w, t, (p) => store(f.reliefNear[p]!, SEAFLOOR_LAYERS.reliefNear, -127, 127)),
    reliefWide: cut(i8(), w, t, (p) => store(f.reliefWide[p]!, SEAFLOOR_LAYERS.reliefWide, -127, 127)),
    seabed: cut(u8(), w, t, (p) => f.seabed[p]!),
  };
}

export function coastTile(
  f: CoastFields,
  w: Window,
  id: GroundTileId,
  header: Omit<CoastHeader, 'kind' | 'id'>,
): CoastTile {
  const t = tileWindow(id);
  const u8 = () => new Uint8Array(GROUND_CELLS);
  const wet = (p: number, value: number, dry: number) => (f.ground[p] === GROUND_STATE.land ? dry : value);
  return {
    header: { kind: 'coast', id, ...header },
    state: cut(u8(), w, t, (p) => packState(f.ground[p]!, f.zone[p]!)),
    shoreDistance: cut(u8(), w, t, (p) =>
      // A water cell is never stored as 0 m: that is how land reads.
      wet(p, store(f.shoreDistance[p]!, COAST_LAYERS.shoreDistance, 1, 255), 0),
    ),
    shoreBearing: cut(u8(), w, t, (p) => {
      const b = f.shoreBearing[p]!;
      return wet(
        p,
        Number.isNaN(b) ? NO_BEARING : store(b, COAST_LAYERS.shoreBearing, 0, 240) % 240,
        NO_BEARING,
      );
    }),
    exposure: cut(u8(), w, t, (p) => wet(p, store(f.exposure[p]!, COAST_LAYERS.exposure, 0, 255), 0)),
    headland: cut(u8(), w, t, (p) => wet(p, store(f.headland[p]!, COAST_LAYERS.headland, 0, 255), 0)),
  };
}
