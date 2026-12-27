import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  type GroundSources,
  GROUND_STATE,
  type LatLon,
  SEABED_CLASSES,
  decodeCoastTile,
  decodeDepth,
  decodeSeafloorTile,
  encodeCoastTile,
  encodeSeafloorTile,
  groundCellAt,
  groundState,
  utcMs,
  zoneState,
} from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { buildGroundTiles } from './build.ts';
import { decodeGebco, mslAboveLatAt } from './elevation.ts';
import { cellIndex, windowOf } from './window.ts';

const fixture = (name: string) => readFileSync(join(import.meta.dirname, '../../../fixtures', name));
const json = (name: string): unknown => JSON.parse(fixture(name).toString('utf8'));
const tiff = () => {
  const b = fixture('emodnet/wcs_dtm2024_amarina_deflate.tif');
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};
const down = () => Promise.reject(new Error('service down'));

/** Real answers saved in the repository. They cover the sea off Xove, not the whole box asked for. */
const sources: GroundSources = {
  depth: () => Promise.resolve(tiff()),
  depthFallback: () => Promise.resolve(fixture('gebco/opendap_gebco2026_amarina.ascii').toString('utf8')),
  seabed: () => Promise.resolve(json('emodnet/geology_wfs_substrate250k_xove.json')),
  coastline: () => Promise.resolve(json('emodnet/osm_overpass_coastline_xove.json')),
};
const ID = '0_185_690';
const NOW = utcMs(1_798_365_600_000);
const at = (p: LatLon) => {
  const c = groundCellAt(p, 0);
  expect(c.tile).toBe(ID);
  return c.index;
};

describe('buildGroundTiles', () => {
  it('gives the depths checked against EMODnet, with land in its place', async () => {
    const { seafloor, coast } = await buildGroundTiles(ID, sources, NOW);
    expect(decodeDepth(seafloor.depth[at({ lat: 43.73, lon: -7.48 })]!)).toBeCloseTo(23.4, 1);
    const state = (p: LatLon) => groundState(coast.state[at(p)]!);
    expect(state({ lat: 43.73, lon: -7.48 })).toBe(GROUND_STATE.sea);
    expect(state({ lat: 43.72, lon: -7.48 })).toBe(GROUND_STATE.land);
    expect(SEABED_CLASSES[seafloor.seabed[at({ lat: 43.74, lon: -7.48 })]!]).toBe('rock');
    // The coast there runs east to west with the sea to the north.
    const bearing = coast.shoreBearing[at({ lat: 43.74, lon: -7.48 })]! * 1.5;
    expect(bearing).toBeGreaterThan(135);
    expect(bearing).toBeLessThan(260);
    expect(seafloor.header).toMatchObject({
      depthSource: 'emodnet',
      smoothedSource: true,
      seabedScale: 250_000,
      builtAt: NOW,
    });
    expect(coast.header).toMatchObject({ maskSource: 'osm', zonesCovered: false });
    expect(coast.state.some((s) => zoneState(s) !== 0)).toBe(false);
  });

  it('keeps OpenStreetMap out of the seafloor file and says so in the coast file', async () => {
    const withCoast = await buildGroundTiles(ID, sources, NOW);
    const without = await buildGroundTiles(ID, { ...sources, coastline: down }, NOW);
    // The seafloor must be the same with or without the coastline, or it would derive from it.
    expect(without.seafloor).toEqual(withCoast.seafloor);
    expect(JSON.stringify(withCoast.seafloor.header)).not.toMatch(/OpenStreetMap/);
    expect(withCoast.coast.header.attribution.join()).toMatch(/OpenStreetMap.*ODbL/);
    expect(without.coast.header.maskSource).toBe('depthSign');
    expect(without.coast.header.attribution.join()).not.toMatch(/OpenStreetMap/);
  });

  it('survives the trip through the file', async () => {
    const { seafloor, coast } = await buildGroundTiles(ID, sources, NOW);
    expect(decodeSeafloorTile(encodeSeafloorTile(seafloor))).toEqual(seafloor);
    expect(decodeCoastTile(encodeCoastTile(coast))).toEqual(coast);
  });

  it('leaves the seabed unknown when the service fails or answers something else', async () => {
    for (const seabed of [down, () => Promise.resolve('<html>'), () => Promise.resolve({ features: [] })]) {
      const { seafloor } = await buildGroundTiles(ID, { ...sources, seabed }, NOW);
      expect(seafloor.header.seabedScale).toBeNull();
      expect(seafloor.seabed.every((v) => v === 0)).toBe(true);
    }
  });

  it('uses GEBCO moved to the lowest tide when EMODnet fails', async () => {
    const { seafloor } = await buildGroundTiles(ID, { ...sources, depth: down }, NOW);
    expect(seafloor.header).toMatchObject({ depthSource: 'gebco', smoothedSource: false });
    expect(seafloor.header.mslAboveLat).toBeCloseTo(2.36, 1);
    expect(seafloor.header.attribution.join()).toMatch(/GEBCO/);
    const depth = decodeDepth(seafloor.depth[at({ lat: 43.74, lon: -7.45 })]!)!;
    const real = await buildGroundTiles(ID, sources, NOW);
    expect(Math.abs(depth - decodeDepth(real.seafloor.depth[at({ lat: 43.74, lon: -7.45 })]!)!)).toBeLessThan(
      8,
    );
  });

  it('rejects without any depth, and where GEBCO has no known offset', async () => {
    await expect(
      buildGroundTiles(ID, { ...sources, depth: down, depthFallback: down }, NOW),
    ).rejects.toThrow();
    // Brest.
    await expect(buildGroundTiles('0_166_700', { ...sources, depth: down }, NOW)).rejects.toThrow(/offset/);
  });
});

describe('GEBCO text', () => {
  const text = fixture('gebco/opendap_gebco2026_amarina.ascii').toString('utf8');
  it('is not turned upside down', () => {
    const w = windowOf({ north: 43.95, south: 43.55, west: -7.9, east: -7.1 }, 1);
    const z = decodeGebco(text, w, 0);
    // From the research: -112 m off the coast, hills inland.
    expect(z[cellIndex(w, { lat: 43.94, lon: -7.5 })]).toBeLessThan(-90);
    expect(z[cellIndex(w, { lat: 43.6, lon: -7.5 })]).toBeGreaterThan(100);
    expect(decodeGebco(text, w, 2)[0]! - z[0]!).toBeCloseTo(2, 3);
  });
  it('refuses anything else', () => {
    const w = windowOf({ north: 43.95, south: 43.55, west: -7.9, east: -7.1 }, 1);
    expect(() => decodeGebco('', w, 2)).toThrow(/GEBCO/);
  });
  it('knows the offset in Galicia only', () => {
    expect(mslAboveLatAt({ lat: 43.73, lon: -7.48 })).toBeCloseTo(2.36, 1);
    expect(mslAboveLatAt({ lat: 48.3, lon: -4.8 })).toBeNull();
  });
});
