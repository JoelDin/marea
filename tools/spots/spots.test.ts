import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { distanceToOutline } from '@marea/bathymetry';
import { closedPortAt, tidePorts, zones } from '@marea/config';
import {
  type GroundTileId,
  type LatLon,
  compassPoint,
  directionTowards,
  distanceKm,
  inBounds,
  GALICIA_BOUNDS,
  joinSpots,
  nodeAt,
  parseOrThrow,
  surroundingNodes,
  zGazetteer,
  zNodeList,
  zSpotsCoast,
  zSpotsConfig,
  zSpotsSeafloor,
} from '@marea/shared';
import { safetyConfig } from '@marea/config';
import { describe, expect, it } from 'vitest';
import { committedGround } from '../ground/committed.ts';
import { DATA } from '../ground/raw.ts';
import { factsOf } from './ground.ts';

const read = (name: string): unknown => JSON.parse(readFileSync(join(DATA, name), 'utf8'));
const config = parseOrThrow(zSpotsConfig, read('spots.json'), 'spots.json');
const seafloor = parseOrThrow(zSpotsSeafloor, read('spots-seafloor.json'), 'spots-seafloor.json');
const coast = parseOrThrow(zSpotsCoast, read('spots-coast.json'), 'spots-coast.json');
const gazetteer = parseOrThrow(zGazetteer, read('gazetteer.json'), 'gazetteer.json');
const nodes = parseOrThrow(zNodeList, read('nodes.json'), 'nodes.json').nodes;
const ground = committedGround();
const { spots } = config;
const turn = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);

describe('committed spots', () => {
  it('has a sensible number, and ground for each', () => {
    expect(spots.length).toBeGreaterThanOrEqual(150);
    expect(spots.length).toBeLessThanOrEqual(600);
    expect(joinSpots(config, seafloor, coast)).toHaveLength(spots.length);
    expect(Object.keys(seafloor.spots)).toHaveLength(spots.length);
    expect(Object.keys(coast.spots)).toHaveLength(spots.length);
  });
  it('says the same as the committed tiles', () => {
    for (const s of spots) {
      const facts = factsOf(ground(s, 0));
      expect(facts?.seafloor, s.id).toEqual(seafloor.spots[s.id]);
      expect(facts?.coast, s.id).toEqual(coast.spots[s.id]);
    }
  });
  it('is in the water, outside closed zones, at a depth that can be fished', () => {
    for (const s of spots) {
      const c = coast.spots[s.id]!;
      const { depth } = seafloor.spots[s.id]!;
      expect(c.state, s.id).toBe('sea');
      expect(c.zone, s.id).toBe('none');
      expect(depth, s.id).toBeGreaterThanOrEqual(0.5);
      expect(depth, s.id).toBeLessThanOrEqual(s.mode === 'shore' ? 40 : 100);
      if (s.mode === 'shore') expect(c.shoreDistanceM, s.id).toBeLessThanOrEqual(300);
      else expect(c.shoreDistanceM, s.id).toBeGreaterThanOrEqual(300);
    }
  });
  it('keeps the margin of every closed zone, measured on the polygons and not on the tiles', () => {
    for (const { properties, geometry } of zones().features) {
      if (properties.effect !== 'closed') continue;
      for (const polygon of geometry.coordinates) {
        for (const s of spots) {
          expect(distanceToOutline(s, polygon), `${s.id} and ${properties.id}`).toBeGreaterThan(
            properties.marginM,
          );
        }
      }
    }
  });
  it('names no islet that is reached only by water', () => {
    // As Salseiras (Xove) and Vilán de Fóra were proposed, 390 and 236 m from the mainland.
    const islets = ['As Salseiras', 'Illa Vilán de Fóra', 'Insua da Cal', 'Illa de Xangal', 'Insuas do Lago'];
    const named = spots.flatMap((s) =>
      s.label.kind === 'place' && s.mode === 'shore' ? [s.label.name] : [],
    );
    expect(named.filter((n) => islets.includes(n))).toEqual([]);
    expect(named).toContain('Punta de Roncadoira');
  });
  it('has harbours, also the sheltered ones', () => {
    const ports = spots.filter((s) => s.access.includes('portRules'));
    expect(ports.length).toBeGreaterThan(30);
    expect(ports.some((s) => coast.spots[s.id]!.exposure <= safetyConfig().shelteredUpTo)).toBe(true);
  });
  it('proposes no harbour where fishing is not allowed, nor any place in Asturias', () => {
    for (const s of spots) {
      if (s.access.includes('portRules')) expect(closedPortAt(s)?.name, s.id).toBeUndefined();
      expect(s.near, s.id).not.toBe('Castropol');
    }
    const names = spots.flatMap((s) => (s.label.kind === 'place' ? [s.label.name] : []));
    for (const banned of ['Raxó', 'Sanxenxo', 'Camariñas', 'Redes', 'Cabo de Cruz', 'San Diego'])
      expect(names.filter((n) => /^(Porto|Peirao|Muelle)/.test(n) && n.endsWith(banned))).toEqual([]);
  });
  it('has no twins', () => {
    expect(new Set(spots.map((s) => s.id)).size).toBe(spots.length);
    const label = (s: (typeof spots)[number]) =>
      s.label.kind === 'place'
        ? `${s.label.name}, ${s.near}`
        : `${s.label.feature} ${s.label.distanceKm} ${compassPoint(directionTowards(s.label.bearing))} ${s.label.nearName}`;
    expect(new Set(spots.map(label)).size).toBe(spots.length);
    // Village harbours are added to the coast already chosen, so they may be nearer.
    const harbour = (s: (typeof spots)[number]) =>
      s.label.kind === 'place' && s.label.placeId.startsWith('osm-');
    for (const a of spots) {
      for (const b of spots) {
        if (a.id < b.id && a.mode === b.mode)
          expect(distanceKm(a, b), `${a.id} ${b.id}`).toBeGreaterThan(harbour(a) || harbour(b) ? 0.24 : 0.99);
      }
    }
  });
  it('has the main village harbours of A Mariña, as spots or at least by name', () => {
    const names = gazetteer.places.filter((p) => p.kind === 'port').map((p) => p.name);
    for (const name of ['Celeiro', 'Burela', 'San Cibrao', 'Morás'])
      expect(names).toContain(`Porto de ${name}`);
    expect(names).toContain('Porto Pesqueiro de Foz');
    for (const id of ['porto-de-celeiro-viveiro', 'porto-de-burela-burela'])
      expect(spots.find((s) => s.id === id)?.access).toContain('portRules');
  });
  it('takes its names from the gazetteer, near the place', () => {
    const places = new Map(gazetteer.places.map((p) => [p.id, p]));
    for (const s of spots) {
      if (s.label.kind !== 'place') continue;
      const place = places.get(s.label.placeId);
      expect(place?.name, s.id).toBe(s.label.name);
      expect(distanceKm(place!, s), s.id).toBeLessThan(0.6);
    }
  });
  it('warns about access, and uses a tide port that can be chosen', () => {
    const ports = new Set(tidePorts().filter((p) => p.selectable).map((p) => p.id)); // prettier-ignore
    for (const s of spots) {
      expect(s.access, s.id).toContain(s.mode === 'shore' ? 'unverified' : 'boatOnly');
      expect(ports.has(s.tidePortId), s.id).toBe(true);
    }
  });
});

describe('orientation of the real coast', () => {
  const bearingOf = (id: string) => coast.spots[id]?.toShore ?? NaN;
  it('turns Esteiro (Xove) to the north-west', () => {
    expect(turn(bearingOf('praia-do-esteiro-xove'), 135)).toBeLessThan(30);
  });
  it.each([
    ['west of Estaca de Bares', 43.79, -7.7, 90],
    ['north of Estaca de Bares', 43.8, -7.688, 180],
    ['west of Fisterra', 42.88, -9.285, 80],
    ['east of Fisterra', 42.885, -9.26, 280],
    ['off Silleiro', 42.105, -8.91, 90],
    ['off As Catedrais', 43.557, -7.158, 180],
  ])('%s', (_name, lat, lon, expected) => {
    expect(turn(factsOf(ground({ lat, lon }, 0))!.coast.toShore!, expected)).toBeLessThan(40);
  });
  it('takes capes and open beaches as exposed, and the inside of the rías as sheltered', () => {
    const { exposedAbove } = safetyConfig();
    const exposure = (id: string) => coast.spots[id]?.exposure ?? NaN;
    for (const id of [
      'punta-da-estaca-de-bares-manon', 'cabo-ortegal-carino', 'cabo-vilan-camarinas', 'cabo-silleiro-baiona',
      'porto-do-curro-carnota', 'praia-do-rostro-cee', 'punta-de-roncadoira-xove',
    ]) expect(exposure(id), id).toBeGreaterThan(exposedAbove); // prettier-ignore
    for (const id of ['illa-de-arousa-a-illa-de-arousa', 'punta-palleiro-catoira', 'praia-de-cotarin-noia', 'praia-da-area-viveiro'])
      expect(exposure(id), id).toBeLessThanOrEqual(exposedAbove); // prettier-ignore
  });
  it('knows that Bares sticks out and the inner ría of Vigo is sheltered', () => {
    expect(factsOf(ground({ lat: 43.8, lon: -7.688 }, 0))!.coast.headland).toBeGreaterThan(0.6);
    expect(factsOf(ground({ lat: 42.24, lon: -8.76 }, 0))!.coast.exposure).toBeLessThan(0.35);
  });
});

describe('committed tiles', () => {
  it('cover the opening view at both levels, each file with its own licence', () => {
    for (const [level, id] of [
      [0, '0_185_690'],
      [1, '1_46_172'],
    ] as const) {
      const g = ground({ lat: 43.73, lon: -7.48 }, level)!;
      expect(g.tile).toBe(id satisfies GroundTileId);
      expect(g.seafloor.header.attribution.join()).not.toMatch(/OpenStreetMap/);
      expect(g.coast.header.attribution.join()).toMatch(/ODbL/);
      expect(g.coast.header.zonesCovered).toBe(true);
    }
  });
  it('agree with single cells asked from EMODnet as text on 2026-12-27', () => {
    const read: readonly (readonly [number, number, number])[] = [
      [42.240104, -8.759896, 38.865],
      [42.529688, -8.899479, 11.984],
      [43.359896, -8.379688, 15.8],
      [42.900521, -9.299479, 34],
    ];
    for (const [lat, lon, depth] of read) {
      expect(factsOf(ground({ lat, lon }, 0))!.seafloor.depth).toBeCloseTo(depth, 1);
    }
  });
});

describe('committed node list', () => {
  const known = new Set(nodes.map(([row, col]) => `${row},${col}`));
  it('is in order, without repeats', () => {
    expect(known.size).toBe(nodes.length);
    expect(nodes.length).toBeGreaterThanOrEqual(260);
    expect(nodes.length).toBeLessThanOrEqual(320);
    const sorted = [...nodes].sort((a, b) => b[0] - a[0] || a[1] - b[1]);
    expect(nodes).toEqual(sorted);
  });
  it('holds the node of every spot and nearly all its neighbours', () => {
    for (const s of spots) {
      const own = nodeAt(s);
      expect(known.has(`${own.row},${own.col}`), s.id).toBe(true);
      const weight = surroundingNodes(s)
        .filter(({ node }) => known.has(`${node.row},${node.col}`))
        .reduce((sum, n) => sum + n.weight, 0);
      // What is missing are neighbours entirely on land.
      expect(weight, s.id).toBeGreaterThan(0.25);
    }
  });
});

describe('committed gazetteer', () => {
  it('has the places people ask for, each inside Galicia and with one id', () => {
    const { places } = gazetteer;
    expect(new Set(places.map((p) => p.id)).size).toBe(places.length);
    expect(places.every((p: LatLon) => inBounds(p, GALICIA_BOUNDS))).toBe(true);
    const wanted = ['Xove', 'Burela', 'Viveiro', 'A Coruña', 'Vigo', 'Muxía', 'Cedeira', 'Fisterra', 'Baiona', 'A Guarda']; // prettier-ignore
    for (const name of wanted) {
      expect(places.some((p) => p.kind === 'town' && p.name === name), name).toBe(true); // prettier-ignore
    }
    expect(places.some((p) => p.kind === 'beach' && /Esteiro/.test(p.name) && p.lat > 43.7)).toBe(true);
    expect(places.some((p) => p.kind === 'cape' && /Ortegal/.test(p.name))).toBe(true);
  });
});
