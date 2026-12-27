import {
  type Bounds,
  type GroundLevel,
  GROUND_CELLS_PER_DEGREE,
  GROUND_TILE_SIZE,
  type GroundTileId,
  type LatLon,
  groundTileBounds,
} from '@marea/shared';

/** A rectangle of ground cells in the world grid of its level. Row 0 is the northernmost, column 0 the westernmost. */
export interface Window {
  readonly level: GroundLevel;
  /** World row of the first row: floor((90 - lat) * cells per degree). */
  readonly row0: number;
  /** World column of the first column: floor((lon + 180) * cells per degree). */
  readonly col0: number;
  readonly rows: number;
  readonly cols: number;
}

export const METRES_PER_DEGREE = 111_320;
const RAD = Math.PI / 180;

export const cellsPerDegree = (w: Window): number => GROUND_CELLS_PER_DEGREE[w.level];
export const rowLat = (w: Window, row: number): number => 90 - (w.row0 + row + 0.5) / cellsPerDegree(w);
export const colLon = (w: Window, col: number): number => (w.col0 + col + 0.5) / cellsPerDegree(w) - 180;
export const cellHeightM = (w: Window): number => METRES_PER_DEGREE / cellsPerDegree(w);
export const cellWidthM = (w: Window, row: number): number => cellHeightM(w) * Math.cos(rowLat(w, row) * RAD);

export const windowBounds = (w: Window): Bounds => {
  const n = cellsPerDegree(w);
  return {
    north: 90 - w.row0 / n,
    south: 90 - (w.row0 + w.rows) / n,
    west: w.col0 / n - 180,
    east: (w.col0 + w.cols) / n - 180,
  };
};

/** Every cell that touches the box. The small number absorbs the rounding of decimal degrees. */
export function windowOf(b: Bounds, level: GroundLevel): Window {
  const n = GROUND_CELLS_PER_DEGREE[level];
  const e = 1e-6;
  const row0 = Math.floor((90 - b.north) * n + e);
  const col0 = Math.floor((b.west + 180) * n + e);
  return {
    level,
    row0,
    col0,
    rows: Math.ceil((90 - b.south) * n - e) - row0,
    cols: Math.ceil((b.east + 180) * n - e) - col0,
  };
}

/** Index of the cell that contains the point, or -1 outside the window. */
export function cellIndex(w: Window, p: LatLon): number {
  const n = cellsPerDegree(w);
  const row = Math.floor((90 - p.lat) * n) - w.row0;
  const col = Math.floor((p.lon + 180) * n) - w.col0;
  return row < 0 || col < 0 || row >= w.rows || col >= w.cols ? -1 : row * w.cols + col;
}
export const cellCentre = (w: Window, index: number): LatLon => ({
  lat: rowLat(w, Math.floor(index / w.cols)),
  lon: colLon(w, index % w.cols),
});

export function tileWindow(id: GroundTileId): Window {
  const b = groundTileBounds(id);
  if (!b) throw new RangeError(`Not a ground tile: ${id}`);
  const [, ty, tx] = id.split('_').map(Number) as [number, number, number];
  return {
    level: b.level,
    row0: ty * GROUND_TILE_SIZE,
    col0: tx * GROUND_TILE_SIZE,
    rows: GROUND_TILE_SIZE,
    cols: GROUND_TILE_SIZE,
  };
}

/** Water needed around a tile: 22.2 km for the offshore limit and 22 km for the exposure rays. */
const MARGIN_M = 25_000;
/** Box to download for a tile. Edges fall on whole level-1 cells, so both levels line up with the source. */
export function sourceArea(id: GroundTileId): Bounds {
  const b = groundTileBounds(id);
  if (!b) throw new RangeError(`Not a ground tile: ${id}`);
  const up = (degrees: number) => Math.ceil(degrees * 20) / 20;
  const dLat = up(MARGIN_M / METRES_PER_DEGREE);
  const widest = Math.max(Math.abs(b.north), Math.abs(b.south));
  const dLon = up(MARGIN_M / (METRES_PER_DEGREE * Math.cos(widest * RAD)));
  const tidy = (v: number) => Math.round(v * 1e6) / 1e6;
  return {
    north: tidy(b.north + dLat),
    south: tidy(b.south - dLat),
    west: tidy(b.west - dLon),
    east: tidy(b.east + dLon),
  };
}
