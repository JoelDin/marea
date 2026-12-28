import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  DEFAULT_POINT,
  GALICIA_BOUNDS,
  GRID_CELL_BUDGET,
  bearing,
  distanceKm,
  forecastTileAt,
  forecastTileBounds,
  forecastTileOfNode,
  forecastTilesFor,
  groundCellAt,
  groundTileBounds,
  groundTilesFor,
  isForecastTileId,
  isGroundTileId,
  nodeAt,
  nodeCentre,
  scoreCellCentre,
  scoreGridBounds,
  scoreGridFor,
  surroundingNodes,
} from './geo.ts';

describe('distance and bearing', () => {
  it('matches known values', () => {
    expect(distanceKm({ lat: 43.72, lon: -7.48 }, { lat: 43.566666, lon: -7.233333 })).toBeCloseTo(26.2, 0);
    expect(bearing({ lat: 43, lon: -8 }, { lat: 44, lon: -8 })).toBeCloseTo(0);
    expect(bearing({ lat: 43, lon: -8 }, { lat: 43, lon: -9 })).toBeCloseTo(270, 0);
  });
});

describe('model nodes', () => {
  it('are centred where Open-Meteo really puts its cells', () => {
    const file = new URL('../../../fixtures/open-meteo/marine-cells-2026-12-28.json', import.meta.url);
    const cells = JSON.parse(readFileSync(file, 'utf8')) as { latitude: number; longitude: number }[];
    for (const c of cells) {
      const centre = nodeCentre(nodeAt({ lat: c.latitude, lon: c.longitude }));
      expect(centre.lat).toBeCloseTo(c.latitude, 3);
      expect(centre.lon).toBeCloseTo(c.longitude, 3);
    }
  });
  it('interpolate with weights that add up to one', () => {
    const around = surroundingNodes(DEFAULT_POINT);
    expect(around.reduce((s, n) => s + n.weight, 0)).toBeCloseTo(1);
    const lat = around.reduce((s, n) => s + n.weight * nodeCentre(n.node).lat, 0);
    expect(lat).toBeCloseTo(DEFAULT_POINT.lat);
    const centre = nodeCentre({ row: 525, col: -90 });
    expect(surroundingNodes(centre).filter((n) => n.weight > 1e-6)).toHaveLength(1);
  });
});

describe('tile ids', () => {
  it('contain the point they were made for', () => {
    const f = forecastTileBounds(forecastTileAt(DEFAULT_POINT))!;
    expect(DEFAULT_POINT.lat >= f.south && DEFAULT_POINT.lat < f.north).toBe(true);
    expect(DEFAULT_POINT.lon >= f.west && DEFAULT_POINT.lon < f.east).toBe(true);
    for (const level of [0, 1] as const) {
      const { tile, index } = groundCellAt(DEFAULT_POINT, level);
      const b = groundTileBounds(tile)!;
      expect(isGroundTileId(tile)).toBe(true);
      const size = (b.north - b.south) / 240;
      const lat = b.north - (Math.floor(index / 240) + 0.5) * size;
      const lon = b.west + ((index % 240) + 0.5) * size;
      expect(Math.abs(lat - DEFAULT_POINT.lat)).toBeLessThanOrEqual(size / 2 + 1e-9);
      expect(Math.abs(lon - DEFAULT_POINT.lon)).toBeLessThanOrEqual(size / 2 + 1e-9);
    }
  });
  it('reject other spellings, paths and places outside Europe', () => {
    for (const id of [
      'f_087_-15',
      'f_87_-15.0',
      '../f_87_-15',
      'f_0_0',
      'f_200_10',
      'f_87_-15 ',
      'f_-0_-15',
    ]) {
      expect(isForecastTileId(id)).toBe(false);
    }
    expect(isForecastTileId('f_87_-15')).toBe(true);
    for (const id of ['2_185_690', '0_0185_690', '0_0_0', '0_185_690/..'])
      expect(isGroundTileId(id)).toBe(false);
  });
  it('cover a view, with a node of padding for the forecast', () => {
    const view = { west: -7.75, south: 43.45, east: -7.21, north: 44.3 };
    expect(forecastTilesFor(view)).toEqual([
      'f_86_-16', 'f_86_-15', 'f_87_-16', 'f_87_-15', 'f_88_-16', 'f_88_-15',
    ]); // prettier-ignore
    for (const p of [view, { ...view, south: 43.5 }]) {
      const ids = forecastTilesFor(p);
      for (const corner of [
        { lat: p.south, lon: p.west },
        { lat: p.north, lon: p.east },
      ])
        for (const { node, weight } of surroundingNodes(corner))
          if (weight > 0) expect(ids).toContain(forecastTileOfNode(node));
    }
    expect(groundTilesFor(view, 1)).toEqual(['1_45_172', '1_46_172']);
  });
});

describe('score grid', () => {
  const phone = { west: -7.86, south: 43.36, east: -7.1, north: 44.08 };
  it('stays inside the cell budget and covers the view', () => {
    for (const zoom of [5, 7.3, 9.5, 12, 17]) {
      for (const quality of ['draft', 'full'] as const) {
        const g = scoreGridFor(phone, zoom, quality);
        expect(g.cols * g.rows).toBeLessThanOrEqual(GRID_CELL_BUDGET[quality]);
        const b = scoreGridBounds(g);
        expect(
          b.west <= phone.west && b.east >= phone.east && b.south <= phone.south && b.north >= phone.north,
        ).toBe(true);
      }
    }
  });
  it('is never finer than the depth grid', () => {
    const tiny = { west: -7.49, south: 43.72, east: -7.48, north: 43.74 };
    const g = scoreGridFor(tiny, 17, 'full');
    const metres = distanceKm(scoreCellCentre(g, 0, 0), scoreCellCentre(g, 1, 0)) * 1000;
    expect(metres).toBeGreaterThan(80);
  });
  it('fits Galicia at the lowest zoom', () => {
    const g = scoreGridFor(GALICIA_BOUNDS, 6.5, 'full');
    expect(g.cols * g.rows).toBeGreaterThan(1000);
  });
});
