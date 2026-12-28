import {
  type Bounds,
  type ForecastGroup,
  type ForecastTile,
  type ForecastVariable,
  type LatLon,
  type UtcMs,
  NODES_PER_DEGREE,
  hourIndexIn,
  readForecast,
  vectorTowards,
  windVector,
  directionFrom,
  directionTowards,
} from '@marea/shared';

/** One real cell of the source model, with the values it gives at one hour. */
export interface ModelCell {
  readonly point: LatLon;
  /** Any node that borrows it holds the same value; this is the nearest one. */
  readonly tile: ForecastTile;
  readonly node: number;
}
/**
 * The real cells behind some tiles, each once. Several nodes may borrow one cell, and an arrow at each of them would
 * repeat a value kilometres away from where it applies (docs/ARCHITECTURE.md 2.1).
 */
export function realCells(tiles: readonly ForecastTile[], group: ForecastGroup): ModelCell[] {
  const best = new Map<string, { readonly km: number; readonly cell: ModelCell }>();
  for (const tile of tiles) {
    tile.header.groups[group].sources.forEach((s, node) => {
      if (!s) return;
      const key = `${s.lat.toFixed(4)} ${s.lon.toFixed(4)}`;
      const old = best.get(key);
      if (!old || s.km < old.km)
        best.set(key, { km: s.km, cell: { point: { lat: s.lat, lon: s.lon }, tile, node } });
    });
  }
  return [...best.values()].map((b) => b.cell);
}
export const cellValue = (c: ModelCell, v: ForecastVariable, t: UtcMs): number | null =>
  readForecast(c.tile, v, c.node, hourIndexIn(c.tile.header, t));

/** Values on the regular grid of model nodes, rows from north to south. NaN = no data. */
export interface NodeField {
  /** Row and column of the first node; rows of the field grow southwards. */
  readonly topRow: number;
  readonly leftCol: number;
  readonly rows: number;
  readonly cols: number;
  readonly values: readonly Float32Array[];
}
export type NodeReader = (tile: ForecastTile, node: number, hour: number) => readonly (number | null)[];
const scalar =
  (v: ForecastVariable): NodeReader =>
  (tile, node, hour) => [readForecast(tile, v, node, hour)];
export const readTemperature = scalar('seaTemperature');
/** Speeds east and north. Directions are only ever interpolated as vectors. */
export const readCurrent: NodeReader = (tile, node, hour) => {
  const speed = readForecast(tile, 'currentSpeed', node, hour);
  const towards = readForecast(tile, 'currentTowards', node, hour);
  if (speed === null || towards === null) return [null, null];
  const { u, v } = vectorTowards(speed, directionTowards(towards));
  return [u, v];
};
export const readWind: NodeReader = (tile, node, hour) => {
  const speed = readForecast(tile, 'windSpeed', node, hour);
  const from = readForecast(tile, 'windFrom', node, hour);
  if (speed === null || from === null) return [null, null];
  const { u, v } = windVector(speed, directionFrom(from));
  return [u, v];
};

export function nodeField(
  tiles: readonly ForecastTile[],
  t: UtcMs,
  channels: number,
  read: NodeReader,
): NodeField | null {
  let [top, bottom, left, right] = [-Infinity, Infinity, Infinity, -Infinity];
  for (const { header } of tiles)
    for (const n of header.nodes) {
      top = Math.max(top, n.row);
      bottom = Math.min(bottom, n.row);
      left = Math.min(left, n.col);
      right = Math.max(right, n.col);
    }
  if (!Number.isFinite(top)) return null;
  const [rows, cols] = [top - bottom + 1, right - left + 1];
  const values = Array.from({ length: channels }, () => new Float32Array(rows * cols).fill(NaN));
  for (const tile of tiles) {
    const hour = hourIndexIn(tile.header, t);
    tile.header.nodes.forEach((n, i) => {
      const at = (top - n.row) * cols + n.col - left;
      read(tile, i, hour).forEach((x, c) => {
        if (x !== null) values[c]![at] = x;
      });
    });
  }
  return { topRow: top, leftCol: left, rows, cols, values };
}
/** Bilinear between the nodes that have data; null when the nearest node has none. */
export function sampleField(f: NodeField, p: LatLon, out: number[]): boolean {
  const y = f.topRow - p.lat * NODES_PER_DEGREE;
  const x = p.lon * NODES_PER_DEGREE - f.leftCol;
  const [r0, c0] = [Math.floor(y), Math.floor(x)];
  const [fy, fx] = [y - r0, x - c0];
  let total = 0;
  out.fill(0);
  for (let k = 0; k < 4; k++) {
    const [r, c] = [r0 + (k >> 1), c0 + (k & 1)];
    if (r < 0 || c < 0 || r >= f.rows || c >= f.cols) continue;
    const i = r * f.cols + c;
    if (Number.isNaN(f.values[0]![i]!)) continue;
    const w = (k >> 1 ? fy : 1 - fy) * (k & 1 ? fx : 1 - fx);
    total += w;
    for (let ch = 0; ch < out.length; ch++) out[ch]! += w * f.values[ch]![i]!;
  }
  if (total < 0.5) return false;
  for (let ch = 0; ch < out.length; ch++) out[ch]! /= total;
  return true;
}
/** Outer edges of the field in degrees: half a node beyond the first and last centres. */
export const fieldBounds = (f: NodeField): Bounds => ({
  north: (f.topRow + 0.5) / NODES_PER_DEGREE,
  south: (f.topRow + 0.5 - f.rows) / NODES_PER_DEGREE,
  west: (f.leftCol - 0.5) / NODES_PER_DEGREE,
  east: (f.leftCol + f.cols - 0.5) / NODES_PER_DEGREE,
});
/** Gives each empty node beside the sea the mean of its neighbours, so the tint reaches the drawn coast. */
export function spread(values: Float32Array, cols: number): Float32Array {
  const out = Float32Array.from(values);
  const rows = values.length / cols;
  for (let i = 0; i < values.length; i++) {
    if (!Number.isNaN(values[i]!)) continue;
    const [r, c] = [Math.floor(i / cols), i % cols];
    let [sum, n] = [0, 0];
    for (let dr = -1; dr <= 1; dr++)
      for (let dc = -1; dc <= 1; dc++) {
        if (r + dr < 0 || r + dr >= rows || c + dc < 0 || c + dc >= cols) continue;
        const v = values[(r + dr) * cols + c + dc]!;
        if (!Number.isNaN(v)) [sum, n] = [sum + v, n + 1];
      }
    if (n > 0) out[i] = sum / n;
  }
  return out;
}
/** Side of a model cell, for the note "Un dato cada 9 km". */
export const NODE_KM = Math.round(111.2 / NODES_PER_DEGREE);
export const isMissingGroup = (tiles: readonly ForecastTile[], group: ForecastGroup): boolean =>
  tiles.length > 0 && tiles.every((t) => t.header.groups[group].fetchedAt === null);
