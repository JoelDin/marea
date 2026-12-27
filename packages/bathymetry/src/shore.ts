import { type LatLon, distanceKm } from '@marea/shared';
import { type ShoreField } from './distance.ts';
import { type Window, cellHeightM, cellWidthM } from './window.ts';

/** Radius of coast that decides the shore direction and how far a headland sticks out. */
const COAST_RADIUS_M = 1000;
const HEADLAND_SMOOTHING_M = 400;
const RAD = Math.PI / 180;

/** Land with water on one of its four sides, by cell. */
function shoreCells(land: Uint8Array, { rows, cols }: Window): Uint8Array {
  const out = new Uint8Array(land.length);
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const p = j * cols + i;
      if (!land[p]) continue;
      if (
        (i > 0 && !land[p - 1]) ||
        (i < cols - 1 && !land[p + 1]) ||
        (j > 0 && !land[p - cols]) ||
        (j < rows - 1 && !land[p + cols])
      ) {
        out[p] = 1;
      }
    }
  }
  return out;
}

/** Calls `visit` for every cell within `radius` metres of p. */
function around(w: Window, p: number, radius: number, visit: (q: number) => void): void {
  const row = Math.floor(p / w.cols);
  const col = p % w.cols;
  const dy = cellHeightM(w);
  const dx = cellWidthM(w, row);
  const down = Math.floor(radius / dy);
  for (let j = Math.max(0, row - down); j <= Math.min(w.rows - 1, row + down); j++) {
    const across = Math.floor(Math.sqrt(radius ** 2 - ((j - row) * dy) ** 2) / dx);
    for (let i = Math.max(0, col - across); i <= Math.min(w.cols - 1, col + across); i++)
      visit(j * w.cols + i);
  }
}

/**
 * Bearing from each water cell towards the shore, degrees; NaN on land or without land in the window.
 *
 * The direction is the sum of the vectors to every shore cell within 1 km of the nearest one, each divided by the
 * cube of its length: a straight coast gives its normal, one odd rock does not turn the answer, and the far bank
 * of a narrow inlet counts for little. In the middle of a channel both banks cancel out; the nearest one decides.
 */
export function shoreBearing(land: Uint8Array, { nearest }: ShoreField, w: Window): Float32Array {
  const shore = shoreCells(land, w);
  const out = new Float32Array(land.length).fill(NaN);
  const lists = new Map<number, Int32Array>();
  const dy = cellHeightM(w);
  for (let p = 0; p < land.length; p++) {
    const q = nearest[p]!;
    if (land[p] || q < 0) continue;
    let list = lists.get(q);
    if (!list) {
      const found: number[] = [];
      around(w, q, COAST_RADIUS_M, (c) => {
        if (shore[c]) found.push(c);
      });
      lists.set(q, (list = Int32Array.from(found)));
    }
    const row = Math.floor(p / w.cols);
    const col = p % w.cols;
    const dx = cellWidthM(w, row);
    let u = 0;
    let v = 0;
    let total = 0;
    for (const c of list) {
      const x = ((c % w.cols) - col) * dx;
      const y = (row - Math.floor(c / w.cols)) * dy;
      const d2 = x * x + y * y;
      const k = 1 / (d2 * Math.sqrt(d2));
      u += x * k;
      v += y * k;
      total += 1 / d2;
    }
    if (Math.hypot(u, v) < 0.15 * total || total === 0) {
      u = ((q % w.cols) - col) * dx;
      v = (row - Math.floor(q / w.cols)) * dy;
    }
    out[p] = (Math.atan2(u, v) / RAD + 360) % 360;
  }
  return out;
}

/**
 * 0 to 1: how far the nearest coast sticks out. On a straight coast half of the circle of 1 km around a shore
 * cell is land; 0 from 45 % up, 1 from 20 % down. Averaged along 400 m of shore.
 */
export function headlandStrength(land: Uint8Array, { nearest }: ShoreField, w: Window): Float32Array {
  const shore = shoreCells(land, w);
  const share = new Map<number, number>();
  const shareAt = (c: number): number => {
    let s = share.get(c);
    if (s === undefined) {
      let all = 0;
      let dry = 0;
      around(w, c, COAST_RADIUS_M, (q) => {
        all++;
        dry += land[q]!;
      });
      share.set(c, (s = dry / all));
    }
    return s;
  };
  const strength = new Map<number, number>();
  const out = new Float32Array(land.length);
  for (let p = 0; p < land.length; p++) {
    const q = nearest[p]!;
    if (land[p] || q < 0) continue;
    let s = strength.get(q);
    if (s === undefined) {
      let sum = 0;
      let count = 0;
      around(w, q, HEADLAND_SMOOTHING_M, (c) => {
        if (!shore[c]) return;
        sum += shareAt(c);
        count++;
      });
      const mean = count > 0 ? sum / count : shareAt(q);
      s = Math.min(1, Math.max(0, (0.45 - mean) / 0.25));
      strength.set(q, s);
    }
    out[p] = s;
  }
  return out;
}

export const EXPOSURE_RAYS = 32;
export const EXPOSURE_RANGE_M = 22_000;
/** Seeing this much open sea is full exposure. */
export const EXPOSURE_FULL_DEG = 90;
/**
 * How much open sea a place faces: degrees of horizon with 22 km of water, 1 from 90 degrees up, 0 on land. Never
 * a share of the whole circle: on a straight ocean coast half of it is land, so a cape would look half sheltered.
 * The range is longer than the rías are wide, and most of them long. Each ray jumps by the distance to the nearest land, so
 * open water costs a few steps. Beyond the window counts as water: windows carry a margin wider than a ray.
 */
export function exposure(land: Uint8Array, { distance }: ShoreField, w: Window): Float32Array {
  const { rows, cols } = w;
  const dy = cellHeightM(w);
  const out = new Float32Array(land.length);
  const rays = Array.from({ length: EXPOSURE_RAYS }, (_, k) => {
    const a = (k * 360 * RAD) / EXPOSURE_RAYS;
    return { east: Math.sin(a), north: Math.cos(a) };
  });
  for (let j = 0; j < rows; j++) {
    const dx = cellWidthM(w, j);
    const least = Math.min(dx, dy) * 0.7;
    for (let i = 0; i < cols; i++) {
      const p = j * cols + i;
      if (land[p]) continue;
      if (distance[p]! > EXPOSURE_RANGE_M) {
        out[p] = 1;
        continue;
      }
      let open = 0;
      for (const { east, north } of rays) {
        // Distances are between cell centres: stay half a cell short of the land they point at.
        let gone = Math.max(least, distance[p]! - dy);
        let clear = true;
        while (gone < EXPOSURE_RANGE_M) {
          const x = Math.round(i + (gone * east) / dx);
          const y = Math.round(j - (gone * north) / dy);
          if (x < 0 || y < 0 || x >= cols || y >= rows) break;
          const q = y * cols + x;
          if (land[q]) {
            clear = false;
            break;
          }
          gone += Math.max(least, distance[q]! - dy);
        }
        if (clear) open++;
      }
      out[p] = Math.min(1, (open * 360) / EXPOSURE_RAYS / EXPOSURE_FULL_DEG);
    }
  }
  return out;
}

/** Longest single stretch of land, in km, on the straight line between two points. */
export function longestLandKm(a: LatLon, b: LatLon, isLand: (lat: number, lon: number) => boolean): number {
  const km = distanceKm(a, b);
  const steps = Math.max(1, Math.ceil(km / 0.1));
  let run = 0;
  let longest = 0;
  for (let k = 0; k <= steps; k++) {
    const f = k / steps;
    run = isLand(a.lat + (b.lat - a.lat) * f, a.lon + (b.lon - a.lon) * f) ? run + km / steps : 0;
    longest = Math.max(longest, run);
  }
  return longest;
}
