import { type LatLon, SEABED_CLASSES, ZONE_STATE, distanceKm, groundTileBounds } from '@marea/shared';
import { zones } from '@marea/config';
import { describe, expect, it } from 'vitest';
import { distanceTo } from './distance.ts';
import { decodeEmodnet } from './elevation.ts';
import { landFromCoastline, landFromDepth, parseCoastline } from './landMask.ts';
import { relief, slopeDegrees } from './relief.ts';
import { parseSeabed, rasterSeabed, seabedClassOf } from './seabed.ts';
import { exposure, headlandStrength, longestLandKm, shoreBearing } from './shore.ts';
import {
  cellCentre,
  cellHeightM,
  cellIndex,
  cellWidthM,
  sourceArea,
  windowBounds,
  windowOf,
} from './window.ts';
import { rasterZones } from './zones.ts';

const box = windowOf({ north: 43.6, south: 43.4, west: -8.2, east: -7.95 }, 0);
const centre = { lat: 43.5, lon: -8.075 };
const paint = (dry: (p: LatLon) => boolean) =>
  Uint8Array.from({ length: box.rows * box.cols }, (_, k) => (dry(cellCentre(box, k)) ? 1 : 0));
const at = <T extends ArrayLike<number>>(layer: T, p: LatLon) => layer[cellIndex(box, p)]!;
const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe('window', () => {
  it('finds the cell of a point and its centre', () => {
    const k = cellIndex(box, centre);
    expect(distanceKm(cellCentre(box, k), centre)).toBeLessThan(0.08);
    expect(cellIndex(box, { lat: 43.61, lon: -8 })).toBe(-1);
    expect(cellIndex(box, { lat: 43.5, lon: -8.21 })).toBe(-1);
  });
  it('asks for 25 km of water around a tile, also far north, on whole level 1 cells', () => {
    for (const id of ['0_185_690', '1_46_172', '0_84_800'] as const) {
      const a = sourceArea(id);
      const t = groundTileBounds(id)!;
      expect(distanceKm({ lat: t.north, lon: t.west }, { lat: t.north, lon: a.west })).toBeGreaterThan(24.9);
      expect(a.north - t.north).toBeGreaterThan(0.22);
      const w = windowOf(a, 0);
      expect([w.row0 % 4, w.col0 % 4, w.rows % 4, w.cols % 4]).toEqual([0, 0, 0, 0]);
      expect(windowBounds(w).west).toBeCloseTo(a.west, 9);
    }
  });
});

describe('distance', () => {
  it('equals the slow way of measuring', () => {
    const w = { ...box, rows: 23, cols: 31 };
    const marked = Uint8Array.from({ length: w.rows * w.cols }, (_, k) => ((k * 7919) % 101 === 0 ? 1 : 0));
    const { distance, nearest } = distanceTo(marked, w);
    for (let p = 0; p < marked.length; p++) {
      const row = Math.floor(p / w.cols);
      let best = Infinity;
      marked.forEach((m, q) => {
        if (!m) return;
        const y = (Math.floor(q / w.cols) - row) * cellHeightM(w);
        const x = ((q % w.cols) - (p % w.cols)) * cellWidthM(w, row);
        best = Math.min(best, Math.hypot(x, y));
      });
      expect(distance[p]).toBeCloseTo(best, 1);
      expect(marked[nearest[p]!]).toBe(1);
    }
  });
  it('says so when there is nothing to measure to', () => {
    const { distance, nearest } = distanceTo(new Uint8Array(box.rows * box.cols), box);
    expect(distance[5]).toBe(Infinity);
    expect(nearest[5]).toBe(-1);
  });
});

describe('shore', () => {
  // A mirrored or swapped axis fails at least one of these.
  it.each([
    ['north', 0, (p: LatLon) => p.lat > centre.lat + 0.01],
    ['east', 90, (p: LatLon) => p.lon > centre.lon + 0.01],
    ['south', 180, (p: LatLon) => p.lat < centre.lat - 0.01],
    ['west', 270, (p: LatLon) => p.lon < centre.lon - 0.01],
  ] as const)('points towards land in the %s', (_name, expected, dry) => {
    const land = paint(dry);
    const bearing = shoreBearing(land, distanceTo(land, box), box);
    expect(turn(at(bearing, centre), expected)).toBeLessThan(3);
  });
  it('is not turned by one rock on a straight coast', () => {
    const land = paint((p) => p.lat < centre.lat - 0.004 || distanceKm(p, { lat: 43.5, lon: -8.068 }) < 0.08);
    const bearing = shoreBearing(land, distanceTo(land, box), box);
    expect(turn(at(bearing, centre), 180)).toBeLessThan(35);
  });
  it('gives open sea, straight coast and harbour their exposure', () => {
    // Seven directions out to sea and the two along the coast.
    const straight = paint((p) => p.lat < 43.5);
    const e = exposure(straight, distanceTo(straight, box), box);
    expect(at(e, { lat: 43.502, lon: centre.lon })).toBeCloseTo(9 / 16, 1);
    expect(at(e, { lat: 43.595, lon: centre.lon })).toBeGreaterThan(0.5);
    expect(at(e, { lat: 43.45, lon: centre.lon })).toBe(0);
    const pond = paint((p) => distanceKm(p, centre) > 1);
    expect(at(exposure(pond, distanceTo(pond, box), box), centre)).toBe(0);
  });
  it('marks a headland and not a bay', () => {
    const cape = paint((p) => p.lat < 43.47 || (p.lat < 43.5 && Math.abs(p.lon - centre.lon) < 0.004));
    const bay = paint((p) => p.lat < 43.5 && !(p.lat > 43.47 && Math.abs(p.lon - centre.lon) < 0.004));
    const strength = (land: Uint8Array, p: LatLon) =>
      at(headlandStrength(land, distanceTo(land, box), box), p);
    expect(strength(cape, { lat: 43.502, lon: centre.lon })).toBeGreaterThan(0.8);
    expect(strength(bay, { lat: 43.473, lon: centre.lon })).toBe(0);
  });
  it('measures the longest stretch of land on a line', () => {
    const land = (lat: number) => (lat > 43.1 && lat < 43.12) || (lat > 43.2 && lat < 43.25);
    expect(longestLandKm({ lat: 43, lon: -8 }, { lat: 43.4, lon: -8 }, land)).toBeCloseTo(5.6, 0);
    expect(longestLandKm({ lat: 43, lon: -8 }, { lat: 43.05, lon: -8 }, land)).toBe(0);
  });
});

describe('relief', () => {
  const ground = (depth: (p: LatLon) => number) =>
    Float32Array.from({ length: box.rows * box.cols }, (_, k) => -depth(cellCentre(box, k)));
  it('measures the slope in degrees', () => {
    // 1 m down for every 100 m north is 0.57 degrees.
    const z = ground((p) => 50 + (p.lat - 43.5) * 1113.2);
    expect(at(slopeDegrees(z, box), centre)).toBeCloseTo(0.573, 2);
    const east = ground((p) => 50 + (p.lon - centre.lon) * 1113.2 * Math.cos((43.5 * Math.PI) / 180));
    expect(at(slopeDegrees(east, box), centre)).toBeCloseTo(0.573, 2);
  });
  it('is positive on a rise, negative in a hollow and zero on a plain slope', () => {
    const near = (p: LatLon) => (distanceKm(p, centre) < 0.09 ? 5 : 0);
    expect(
      at(
        relief(
          ground((p) => 30 - near(p)),
          box,
          3,
        ),
        centre,
      ),
    ).toBeGreaterThan(4);
    expect(
      at(
        relief(
          ground((p) => 30 + near(p)),
          box,
          3,
        ),
        centre,
      ),
    ).toBeLessThan(-4);
    expect(
      at(
        relief(
          ground((p) => 50 + (p.lat - 43.5) * 1113.2),
          box,
          3,
        ),
        centre,
      ),
    ).toBeCloseTo(0, 2);
  });
  it('does not take the edge of a plain beach for a reef', () => {
    // Land south of 43.5, deepening 2 m per 100 m.
    const z = ground((p) => (p.lat - 43.5) * 2226.4);
    const edge = { lat: 43.5015, lon: centre.lon };
    expect(at(z, edge)).toBeLessThan(0);
    expect(Math.abs(at(relief(z, box, 3), edge))).toBeLessThan(0.1);
    expect(Math.abs(at(relief(z, box, 10), edge))).toBeLessThan(0.1);
  });
});

describe('land from the coastline', () => {
  const island = (clockwise: boolean) => {
    const ring = [
      [43.49, -8.09],
      [43.49, -8.06],
      [43.51, -8.06],
      [43.51, -8.09],
      [43.49, -8.09],
    ].map(([lat, lon]) => ({ lat: lat!, lon: lon! }));
    return { elements: [{ type: 'way', geometry: clockwise ? ring.reverse() : ring }] };
  };
  const deep = new Float32Array(box.rows * box.cols).fill(-20);
  it('has land on the left of the line', () => {
    const land = landFromCoastline(parseCoastline(island(false)), box, deep);
    expect(at(land, centre)).toBe(1);
    expect(at(land, { lat: 43.5, lon: -8.1 })).toBe(0);
    expect(at(land, { lat: 43.5, lon: -8.0 })).toBe(0);
    // Rows without any crossing follow the depth grid.
    expect(at(land, { lat: 43.55, lon: -8.075 })).toBe(0);
    const lake = landFromCoastline(
      parseCoastline(island(true)),
      box,
      deep.map((v) => -v),
    );
    expect(at(lake, centre)).toBe(0);
    expect(at(lake, { lat: 43.5, lon: -8.1 })).toBe(1);
  });
  it('refuses an answer that ran out of time', () => {
    expect(() => parseCoastline({ elements: [], remark: 'runtime error: Query timed out' })).toThrow(
      /incomplete/,
    );
  });
  it('falls back on the sign of the depth', () => {
    expect([...landFromDepth(Float32Array.of(-3, 0, 5, NaN))]).toEqual([0, 1, 1, 0]);
  });
});

describe('seabed', () => {
  it('reads the seven classes before the five', () => {
    expect(seabedClassOf('13', '1')).toBe('muddySand');
    expect(seabedClassOf(null, 5)).toBe('rock');
    expect(seabedClassOf(undefined, 6)).toBe('unknown');
  });
  const square = (id: string, folk: number, w: number, e: number) => ({
    id,
    properties: { folk_7cl: folk },
    geometry: { type: 'Polygon', coordinates: [[[w, 43.45], [e, 43.45], [e, 43.55], [w, 43.55], [w, 43.45]]] }, // prettier-ignore
  });
  it('fills narrow gaps and leaves wide ones unknown', () => {
    const shapes = parseSeabed({ features: [square('a', 5, -8.15, -8.08), square('b', 2, -8.076, -8.05)] });
    const grid = rasterSeabed(shapes, box);
    const classAt = (lon: number) => SEABED_CLASSES[at(grid, { lat: 43.5, lon })];
    expect(classAt(-8.1)).toBe('rock');
    expect(classAt(-8.06)).toBe('sand');
    expect(classAt(-8.0785)).not.toBe('unknown');
    expect(classAt(-8.0)).toBe('unknown');
  });
  it('gives the same map whatever the order of the answer', () => {
    const a = square('a', 5, -8.15, -8.05);
    const b = square('b', 2, -8.1, -8.0);
    expect(rasterSeabed(parseSeabed({ features: [a, b] }), box)).toEqual(
      rasterSeabed(parseSeabed({ features: [b, a] }), box),
    );
  });
  it('refuses metres', () => {
    const f = square('a', 5, -900000, -890000);
    expect(() => parseSeabed({ features: [f] })).toThrow(/degrees/);
  });
});

describe('closed zones', () => {
  const grid = windowOf({ north: 43.68, south: 43.61, west: -8.12, east: -8.02 }, 0);
  const flags = rasterZones(zones(), grid);
  const flagAt = (lat: number, lon: number) => flags[cellIndex(grid, { lat, lon })];
  it('marks the inside, the margin and the outside of the Esteiro reserve', () => {
    expect(flagAt(43.638, -8.063)).toBe(ZONE_STATE.closed);
    // About 200 m and 1.5 km west of its western corner.
    expect(flagAt(43.6398, -8.0708)).toBe(ZONE_STATE.margin);
    expect(flagAt(43.6398, -8.087)).toBe(ZONE_STATE.none);
  });
  it('leaves out a zone closed for boats only, which a tile cannot express', () => {
    const only = zones().features.filter((f) => f.properties.closedModes.length < 2);
    expect(only.length).toBeGreaterThan(0);
    expect(rasterZones({ type: 'FeatureCollection', features: only }, grid).some((v) => v !== 0)).toBe(false);
  });
});

it('refuses a depth picture that is not one', async () => {
  await expect(decodeEmodnet(new TextEncoder().encode('<html>').buffer, box)).rejects.toThrow();
});
