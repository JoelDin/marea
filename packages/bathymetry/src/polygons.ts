import { type Window, colLon, rowLat } from './window.ts';

export type Ring = readonly (readonly number[])[];
export type Polygon = readonly Ring[];

/** Calls `visit` for every cell whose centre is inside the polygon, holes excluded. Rings are [lon, lat]. */
export function fillPolygon(polygon: Polygon, w: Window, visit: (index: number) => void): void {
  let lo = Infinity;
  let hi = -Infinity;
  for (const [, lat] of polygon.flat()) {
    lo = Math.min(lo, lat!);
    hi = Math.max(hi, lat!);
  }
  const top = rowLat(w, 0);
  const perRow = top - rowLat(w, 1);
  const left = colLon(w, 0);
  const perCol = colLon(w, 1) - left;
  const from = Math.max(0, Math.ceil((top - hi) / perRow));
  const to = Math.min(w.rows - 1, Math.floor((top - lo) / perRow));
  if (from > to) return;
  const crossings: number[][] = Array.from({ length: to - from + 1 }, () => []);
  for (const ring of polygon) {
    for (let k = 0; k < ring.length; k++) {
      const [ax, ay] = ring[k]! as [number, number];
      const [bx, by] = ring[(k + 1) % ring.length]! as [number, number];
      if (ay === by) continue;
      const a = Math.max(from, Math.floor((top - Math.max(ay, by)) / perRow));
      const b = Math.min(to, Math.ceil((top - Math.min(ay, by)) / perRow));
      for (let j = a; j <= b; j++) {
        const lat = rowLat(w, j);
        if (ay > lat !== by > lat) crossings[j - from]!.push(ax + ((bx - ax) * (lat - ay)) / (by - ay));
      }
    }
  }
  for (let j = from; j <= to; j++) {
    const xs = crossings[j - from]!.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const first = Math.max(0, Math.ceil((xs[k]! - left) / perCol));
      const last = Math.min(w.cols - 1, Math.ceil((xs[k + 1]! - left) / perCol) - 1);
      for (let i = first; i <= last; i++) visit(j * w.cols + i);
    }
  }
}
