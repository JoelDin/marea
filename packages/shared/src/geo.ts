import { directionTowards } from './angles.ts';
import { type DirectionTowards, clamp } from './units.ts';

export interface LatLon {
  readonly lat: number;
  readonly lon: number;
}
export interface Bounds {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}

/** The app answers inside this box only. */
export const EUROPE_BOUNDS: Bounds = { west: -32, south: 27, east: 42, north: 72 };
/** Precomputed area with tide tables, regulations and closed zones. */
export const GALICIA_BOUNDS: Bounds = { west: -9.75, south: 41.75, east: -6.75, north: 44.25 };
/** The sea off Xove. The harbour point 43.72, -7.48 is on land. */
export const DEFAULT_POINT: LatLon = { lat: 43.73, lon: -7.48 };

export const inBounds = (p: LatLon, b: Bounds): boolean =>
  p.lat >= b.south && p.lat <= b.north && p.lon >= b.west && p.lon <= b.east;

const RAD = Math.PI / 180;
const EARTH_KM = 6371.0088;

export function distanceKm(a: LatLon, b: LatLon): number {
  const h =
    Math.sin(((b.lat - a.lat) * RAD) / 2) ** 2 +
    Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(((b.lon - a.lon) * RAD) / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}
export function bearing(a: LatLon, b: LatLon): DirectionTowards {
  const dLon = (b.lon - a.lon) * RAD;
  const y = Math.sin(dLon) * Math.cos(b.lat * RAD);
  const x =
    Math.cos(a.lat * RAD) * Math.sin(b.lat * RAD) -
    Math.sin(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.cos(dLon);
  return directionTowards(Math.atan2(y, x) / RAD);
}

// ---------------------------------------------------------------------------------------------------------
// Model nodes. Open-Meteo marine cells are centred on n / 12 degrees, about 9.3 x 6.7 km. Until 27 December 2026 the
// service placed them half a cell away by mistake, and the server
// logs when most cells answer from far away, in case they move again.

export const NODES_PER_DEGREE = 12;
export interface ModelNode {
  /** The nearest to lat * 12 */
  readonly row: number;
  /** The nearest to lon * 12 */
  readonly col: number;
}
export const nodeAt = (p: LatLon): ModelNode => ({
  row: Math.floor(p.lat * NODES_PER_DEGREE + 0.5),
  col: Math.floor(p.lon * NODES_PER_DEGREE + 0.5),
});
export const nodeCentre = (n: ModelNode): LatLon => ({
  lat: n.row / NODES_PER_DEGREE,
  lon: n.col / NODES_PER_DEGREE,
});

/** The four nodes around a point and their bilinear weights, which sum to 1. */
export function surroundingNodes(p: LatLon): readonly { node: ModelNode; weight: number }[] {
  const y = p.lat * NODES_PER_DEGREE;
  const x = p.lon * NODES_PER_DEGREE;
  const row = Math.floor(y);
  const col = Math.floor(x);
  const fy = y - row;
  const fx = x - col;
  return [
    { node: { row, col }, weight: (1 - fy) * (1 - fx) },
    { node: { row, col: col + 1 }, weight: (1 - fy) * fx },
    { node: { row: row + 1, col }, weight: fy * (1 - fx) },
    { node: { row: row + 1, col: col + 1 }, weight: fy * fx },
  ];
}

// ---------------------------------------------------------------------------------------------------------
// Forecast tiles: 0.5 x 0.5 degrees, 6 x 6 nodes. Id "f_<floor(row/6)>_<floor(col/6)>". The edges are half a node
// outside the first and last nodes, so a tile starts 1/24 of a degree south and west of a half degree.

export const FORECAST_TILE_NODES = 6;
export type ForecastTileId = `f_${number}_${number}`;
export const forecastTileOfNode = (n: ModelNode): ForecastTileId =>
  `f_${Math.floor(n.row / FORECAST_TILE_NODES)}_${Math.floor(n.col / FORECAST_TILE_NODES)}`;
export const forecastTileAt = (p: LatLon): ForecastTileId => forecastTileOfNode(nodeAt(p));

function parseIds(id: string, pattern: RegExp): number[] | null {
  const m = pattern.exec(id);
  return m ? m.slice(1).map(Number) : null;
}
export function forecastTileBounds(id: string): Bounds | null {
  const p = parseIds(id, /^f_(-?\d{1,3})_(-?\d{1,3})$/);
  if (!p) return null;
  const [y, x] = p as [number, number];
  const edge = (tile: number) => (tile * FORECAST_TILE_NODES - 0.5) / NODES_PER_DEGREE;
  return { south: edge(y), north: edge(y + 1), west: edge(x), east: edge(x + 1) };
}
const overlaps = (a: Bounds, b: Bounds) =>
  a.west < b.east && a.east > b.west && a.south < b.north && a.north > b.south;
export function isForecastTileId(id: string): id is ForecastTileId {
  const b = forecastTileBounds(id);
  const canonical = id.replace(/_(-?\d+)/g, (_all, n: string) => `_${Number(n)}`);
  return b !== null && id === canonical && overlaps(b, EUROPE_BOUNDS);
}
/** Tiles needed to interpolate anywhere in the box: one node of padding on each side. */
export function forecastTilesFor(b: Bounds): ForecastTileId[] {
  const tile = (node: number) => Math.floor(node / FORECAST_TILE_NODES);
  const [south, north] = [Math.floor(b.south * NODES_PER_DEGREE), Math.ceil(b.north * NODES_PER_DEGREE)];
  const [west, east] = [Math.floor(b.west * NODES_PER_DEGREE), Math.ceil(b.east * NODES_PER_DEGREE)];
  const out: ForecastTileId[] = [];
  for (let y = tile(south); y <= tile(north); y++)
    for (let x = tile(west); x <= tile(east); x++) out.push(`f_${y}_${x}`);
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Ground tiles (seafloor and coast). 240 x 240 cells, first row at the north edge, first column at the west.
// Level 0: 1/960 degree cells, 0.25 degree tiles. Level 1: 1/240 degree cells, 1 degree tiles.

export const GROUND_TILE_SIZE = 240;
export type GroundLevel = 0 | 1;
export const GROUND_CELLS_PER_DEGREE: Record<GroundLevel, number> = { 0: 960, 1: 240 };
const groundSpan = (level: GroundLevel) => GROUND_TILE_SIZE / GROUND_CELLS_PER_DEGREE[level];

/** "<level>_<floor((90-lat)/span)>_<floor((lon+180)/span)>" */
export type GroundTileId = `${GroundLevel}_${number}_${number}`;

export interface GroundCell {
  readonly tile: GroundTileId;
  /** row * 240 + column, the index into every layer of the tile. */
  readonly index: number;
}
export function groundCellAt(p: LatLon, level: GroundLevel): GroundCell {
  const n = GROUND_CELLS_PER_DEGREE[level];
  const row = Math.floor((90 - p.lat) * n);
  const col = Math.floor((p.lon + 180) * n);
  const ty = Math.floor(row / GROUND_TILE_SIZE);
  const tx = Math.floor(col / GROUND_TILE_SIZE);
  return {
    tile: `${level}_${ty}_${tx}`,
    index: (row - ty * GROUND_TILE_SIZE) * GROUND_TILE_SIZE + (col - tx * GROUND_TILE_SIZE),
  };
}
export function groundTileBounds(id: string): (Bounds & { readonly level: GroundLevel }) | null {
  const p = parseIds(id, /^([01])_(\d{1,4})_(\d{1,4})$/);
  if (!p) return null;
  const [l, ty, tx] = p as [number, number, number];
  const level = l as GroundLevel;
  const span = groundSpan(level);
  const north = 90 - ty * span;
  const west = tx * span - 180;
  return { level, north, south: north - span, west, east: west + span };
}
export function isGroundTileId(id: string): id is GroundTileId {
  const b = groundTileBounds(id);
  return (
    b !== null &&
    id === `${b.level}_${(90 - b.north) / groundSpan(b.level)}_${(b.west + 180) / groundSpan(b.level)}` &&
    overlaps(b, EUROPE_BOUNDS)
  );
}
export function groundTilesFor(b: Bounds, level: GroundLevel): GroundTileId[] {
  const span = groundSpan(level);
  const out: GroundTileId[] = [];
  for (let y = Math.floor((90 - b.north) / span); y <= Math.floor((90 - b.south) / span); y++)
    for (let x = Math.floor((b.west + 180) / span); x <= Math.floor((b.east + 180) / span); x++)
      out.push(`${level}_${y}_${x}`);
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// Score grid: square cells of a Web Mercator world split 2^k times, so images and textures need no warping.

export interface ScoreGrid {
  /** Cells across the world = 2^k. k = 18 is about 110 m on the ground in Galicia. */
  readonly k: number;
  /** Column and row of the first cell; rows grow southwards. */
  readonly x0: number;
  readonly y0: number;
  readonly cols: number;
  readonly rows: number;
}
export const MIN_GRID_K = 12;
/** One more split would be finer than the 1/960 degree depth grid. */
export const MAX_GRID_K = 18;

export const mercatorX = (lon: number): number => (lon + 180) / 360;
export const mercatorY = (lat: number): number =>
  0.5 - Math.log(Math.tan(Math.PI / 4 + (lat * RAD) / 2)) / (2 * Math.PI);
export const inverseMercatorY = (y: number): number =>
  (2 * Math.atan(Math.exp(Math.PI * (1 - 2 * y))) - Math.PI / 2) / RAD;

/** `draft` is used while the time scrubber moves, `full` once it rests. */
export type GridQuality = 'draft' | 'full';
export const GRID_CELL_BUDGET: Record<GridQuality, number> = { draft: 8_000, full: 60_000 };

/** Cell level for a view: 4 to 8 CSS pixels per cell (draft: 8 to 16), then coarser until the budget fits. */
export function scoreGridFor(view: Bounds, zoom: number, quality: GridQuality): ScoreGrid {
  let k = clamp(Math.floor(zoom) + (quality === 'full' ? 7 : 6), MIN_GRID_K, MAX_GRID_K);
  for (; ; k--) {
    const n = 2 ** k;
    const x0 = Math.floor(mercatorX(view.west) * n);
    const y0 = Math.floor(mercatorY(view.north) * n);
    const cols = Math.floor(mercatorX(view.east) * n) - x0 + 1;
    const rows = Math.floor(mercatorY(view.south) * n) - y0 + 1;
    if (cols * rows <= GRID_CELL_BUDGET[quality] || k === MIN_GRID_K) return { k, x0, y0, cols, rows };
  }
}
export function scoreCellCentre(g: ScoreGrid, col: number, row: number): LatLon {
  const n = 2 ** g.k;
  return {
    lat: inverseMercatorY((g.y0 + row + 0.5) / n),
    lon: ((g.x0 + col + 0.5) / n) * 360 - 180,
  };
}
export const scoreGridBounds = (g: ScoreGrid): Bounds => {
  const n = 2 ** g.k;
  return {
    west: (g.x0 / n) * 360 - 180,
    east: ((g.x0 + g.cols) / n) * 360 - 180,
    north: inverseMercatorY(g.y0 / n),
    south: inverseMercatorY((g.y0 + g.rows) / n),
  };
};
/** Ground level whose cells are not finer than needed for a grid level. */
export const groundLevelFor = (k: number): GroundLevel => (k >= 17 ? 0 : 1);
