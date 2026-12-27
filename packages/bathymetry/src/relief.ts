import { type Elevation } from './elevation.ts';
import { type Window, cellHeightM, cellWidthM } from './window.ts';

/**
 * Ground that is always under water: the only cells that take part in slope and relief. It is told from the depth
 * grid alone, never from the coastline, so that the seafloor files owe nothing to OpenStreetMap.
 */
export const isSeabed = (elevation: Elevation, p: number): boolean => elevation[p]! < 0;

/** Horn slope in degrees. A neighbour that is land or dries repeats the centre, or every cliff would be a drop-off. */
export function slopeDegrees(elevation: Elevation, w: Window): Float32Array {
  const { rows, cols } = w;
  const dy = cellHeightM(w);
  const out = new Float32Array(rows * cols);
  for (let j = 1; j < rows - 1; j++) {
    const dx = cellWidthM(w, j);
    for (let i = 1; i < cols - 1; i++) {
      const p = j * cols + i;
      if (!isSeabed(elevation, p)) continue;
      const centre = elevation[p]!;
      const at = (q: number) => (isSeabed(elevation, q) ? elevation[q]! : centre);
      const nw = at(p - cols - 1);
      const ne = at(p - cols + 1);
      const sw = at(p + cols - 1);
      const se = at(p + cols + 1);
      const gx = (ne + 2 * at(p + 1) + se - (nw + 2 * at(p - 1) + sw)) / (8 * dx);
      const gy = (nw + 2 * at(p - cols) + ne - (sw + 2 * at(p + cols) + se)) / (8 * dy);
      out[p] = (Math.atan(Math.hypot(gx, gy)) * 180) / Math.PI;
    }
  }
  return out;
}

/** Least share of opposite pairs that must be seabed for the relief beside a shore to mean anything. */
const LEAST_PAIRS = 1 / 8;

/**
 * Metres shallower (+) or deeper (-) than the mean seabed in the square of `radius` cells to each side.
 * Zero on land and on drying ground.
 *
 * Beside a shore the square is cut on one side, and every cell of a plain slope would look like a reef because
 * only deeper water is left to compare with. There, a neighbour counts only if the cell opposite is seabed too: a
 * slope cancels out and real relief stays. In open water that is the same mean.
 */
export function relief(elevation: Elevation, w: Window, radius: number): Float32Array {
  const { rows, cols } = w;
  const wide = cols + 1;
  const sum = new Float64Array(wide * (rows + 1));
  const count = new Int32Array(wide * (rows + 1));
  for (let j = 0; j < rows; j++) {
    let s = 0;
    let c = 0;
    for (let i = 0; i < cols; i++) {
      const p = j * cols + i;
      if (isSeabed(elevation, p)) {
        s += elevation[p]!;
        c++;
      }
      const q = (j + 1) * wide + i + 1;
      sum[q] = sum[q - wide]! + s;
      count[q] = count[q - wide]! + c;
    }
  }
  const all = (2 * radius + 1) ** 2;
  const beside = (p: number, j: number, i: number): number => {
    let s = 0;
    let pairs = 0;
    const down = Math.min(radius, j, rows - 1 - j);
    const across = Math.min(radius, i, cols - 1 - i);
    for (let y = 0; y <= down; y++) {
      for (let x = y === 0 ? 1 : -across; x <= across; x++) {
        const q = y * cols + x;
        if (!isSeabed(elevation, p + q) || !isSeabed(elevation, p - q)) continue;
        s += elevation[p + q]! + elevation[p - q]!;
        pairs++;
      }
    }
    return pairs < (LEAST_PAIRS * (all - 1)) / 2 ? 0 : elevation[p]! - (s + elevation[p]!) / (2 * pairs + 1);
  };
  const out = new Float32Array(rows * cols);
  for (let j = 0; j < rows; j++) {
    const y0 = Math.max(0, j - radius) * wide;
    const y1 = Math.min(rows, j + radius + 1) * wide;
    for (let i = 0; i < cols; i++) {
      const p = j * cols + i;
      if (!isSeabed(elevation, p)) continue;
      const x0 = Math.max(0, i - radius);
      const x1 = Math.min(cols, i + radius + 1);
      const s = sum[y1 + x1]! - sum[y0 + x1]! - sum[y1 + x0]! + sum[y0 + x0]!;
      const c = count[y1 + x1]! - count[y0 + x1]! - count[y1 + x0]! + count[y0 + x0]!;
      out[p] = c === all ? elevation[p]! - s / c : beside(p, j, i);
    }
  }
  return out;
}
