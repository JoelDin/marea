import { parseOrThrow, z } from '@marea/shared';
import { type Elevation } from './elevation.ts';
import { type Window, colLon, rowLat } from './window.ts';

const zOverpass = z.object({
  remark: z.optional(z.string()),
  elements: z.array(
    z.object({
      geometry: z.optional(z.array(z.nullable(z.object({ lat: z.number(), lon: z.number() })))),
    }),
  ),
});
type Point = { readonly lat: number; readonly lon: number };
export type Coastline = readonly (readonly Point[])[];

/** Overpass answers 200 with a `remark` and few or no elements when it runs out of time. That is a failure. */
export function parseCoastline(json: unknown): Coastline {
  const { remark, elements } = parseOrThrow(zOverpass, json, 'coastline');
  if (remark !== undefined && /error|timed out|out of memory/i.test(remark)) {
    throw new Error(`coastline is incomplete: ${remark}`);
  }
  const lines: Point[][] = [];
  for (const { geometry } of elements) {
    // A null marks a stretch outside the box asked for.
    let line: Point[] = [];
    for (const p of geometry ?? []) {
      if (p) line.push(p);
      else {
        if (line.length > 1) lines.push(line);
        line = [];
      }
    }
    if (line.length > 1) lines.push(line);
  }
  return lines;
}

/**
 * 1 = land. OpenStreetMap coastlines have land on the left, so walking east along a row, a line going north
 * leads into water and a line going south leads onto land. Only crossings inside the window count: the
 * coast is complete there. A row without crossings is all land or all water, which the depth grid decides.
 */
export function landFromCoastline(coast: Coastline, w: Window, elevation: Elevation): Uint8Array {
  const { rows, cols } = w;
  const crossings: { readonly lon: number; readonly north: boolean }[][] = Array.from(
    { length: rows },
    () => [],
  );
  const west = colLon(w, -0.5);
  const east = colLon(w, cols - 0.5);
  const perRow = rowLat(w, 0) - rowLat(w, 1);
  const top = rowLat(w, 0);
  for (const line of coast) {
    for (let k = 1; k < line.length; k++) {
      const a = line[k - 1]!;
      const b = line[k]!;
      const lo = Math.min(a.lat, b.lat);
      const hi = Math.max(a.lat, b.lat);
      const last = Math.min(rows - 1, Math.floor((top - lo) / perRow + 1e-9));
      for (let j = Math.max(0, Math.ceil((top - hi) / perRow - 1e-9)); j <= last; j++) {
        const lat = rowLat(w, j);
        if (lat < lo || lat >= hi) continue;
        const lon = a.lon + ((b.lon - a.lon) * (lat - a.lat)) / (b.lat - a.lat);
        if (lon >= west && lon <= east) crossings[j]!.push({ lon, north: b.lat > a.lat });
      }
    }
  }
  const land = new Uint8Array(rows * cols);
  for (let j = 0; j < rows; j++) {
    const row = crossings[j]!.sort((p, q) => p.lon - q.lon);
    let state: number;
    if (row.length > 0) state = row[0]!.north ? 1 : 0;
    else {
      let high = 0;
      let known = 0;
      for (let i = 0; i < cols; i++) {
        const v = elevation[j * cols + i]!;
        if (Number.isNaN(v)) continue;
        known++;
        if (v >= 0) high++;
      }
      state = high * 2 > known ? 1 : 0;
    }
    let k = 0;
    for (let i = 0; i < cols; i++) {
      const lon = colLon(w, i);
      while (k < row.length && row[k]!.lon <= lon) state = row[k++]!.north ? 0 : 1;
      land[j * cols + i] = state;
    }
  }
  return land;
}

/** Without a coastline, whatever dries at the lowest tide counts as land. Polders below LAT come out as sea. */
export function landFromDepth(elevation: Elevation): Uint8Array {
  return Uint8Array.from(elevation, (v) => (v >= 0 ? 1 : 0));
}
