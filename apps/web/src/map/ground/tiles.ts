import {
  type CoastTile,
  type GroundTileId,
  type SeafloorTile,
  GROUND_CELLS,
  GROUND_STATE,
  GROUND_TILE_SIZE,
  NO_DEPTH,
  groundState,
  groundTileBounds,
} from '@marea/shared';
import { type ValueGrid } from './contours.ts';

const SIZE = GROUND_TILE_SIZE;
/** Depth at the dark end of the tint. Deeper water looks the same. */
export const DEEPEST_TINT = 200;

/** What the graphics card needs of one tile. */
export interface GroundPixels {
  readonly id: GroundTileId;
  /** RGBA: tint position x known, known depth, water, enclosed water. Smooth, so that the card may interpolate. */
  readonly relief: Uint8Array<ArrayBuffer>;
  /** Index into SEABED_CLASSES + 1; 0 = not water. Codes: never interpolated. */
  readonly seabed: Uint8Array<ArrayBuffer>;
  /** 0 closed inlet to 255 open sea; 0 on land. */
  readonly exposure: Uint8Array<ArrayBuffer>;
}
/** Under this exposure the model sees nothing of its own: inner rías and harbours. Same limit as in scoring.json. */
export const ENCLOSED = 0.35;
const isWater = (packed: number) => groundState(packed) !== GROUND_STATE.land;
/** 0 at the shore, 1 at DEEPEST_TINT; the first metres take most of the range, as on a chart. */
export const tintPosition = (depth: number): number =>
  Math.min(1, Math.log1p(Math.max(0, depth) / 5) / Math.log1p(DEEPEST_TINT / 5));

export function groundPixels(
  id: GroundTileId,
  coast: CoastTile,
  seafloor: SeafloorTile | null,
): GroundPixels {
  const relief = new Uint8Array(GROUND_CELLS * 4);
  const seabed = new Uint8Array(GROUND_CELLS);
  const exposure = new Uint8Array(GROUND_CELLS);
  for (let i = 0; i < GROUND_CELLS; i++) {
    const water = isWater(coast.state[i]!);
    const raw = seafloor?.depth[i] ?? NO_DEPTH;
    const known = water && raw !== NO_DEPTH;
    relief[i * 4] = known ? Math.round(tintPosition((raw - 1000) / 10) * 255) : 0;
    relief[i * 4 + 1] = known ? 255 : 0;
    relief[i * 4 + 2] = water ? 255 : 0;
    relief[i * 4 + 3] = water && coast.exposure[i]! < ENCLOSED * 255 ? 255 : 0;
    seabed[i] = water && seafloor ? seafloor.seabed[i]! + 1 : 0;
    exposure[i] = water ? coast.exposure[i]! : 0;
  }
  return { id, relief, seabed, exposure };
}

/** Depths of neighbouring tiles of one level side by side, so that contours cross tile edges without a gap. */
export function depthMosaic(
  tiles: ReadonlyMap<GroundTileId, { readonly coast: CoastTile; readonly seafloor: SeafloorTile }>,
): ValueGrid | null {
  const placed = [...tiles].flatMap(([id, t]) => {
    const b = groundTileBounds(id);
    return b ? [{ t, b }] : [];
  });
  const first = placed[0];
  if (!first) return null;
  const span = first.b.east - first.b.west;
  const step = span / SIZE;
  const west = Math.min(...placed.map((p) => p.b.west));
  const north = Math.max(...placed.map((p) => p.b.north));
  const cols = Math.round((Math.max(...placed.map((p) => p.b.east)) - west) / step);
  const rows = Math.round((north - Math.min(...placed.map((p) => p.b.south))) / step);
  const values = new Float32Array(cols * rows).fill(NaN);
  for (const { t, b } of placed) {
    const [c0, r0] = [Math.round((b.west - west) / step), Math.round((north - b.north) / step)];
    for (let i = 0; i < GROUND_CELLS; i++) {
      const raw = t.seafloor.depth[i]!;
      if (raw === NO_DEPTH || !isWater(t.coast.state[i]!)) continue;
      const c = i % SIZE;
      values[(r0 + (i - c) / SIZE) * cols + c0 + c] = (raw - 1000) / 10;
    }
  }
  return { cols, rows, values, west: west + step / 2, north: north - step / 2, step };
}
