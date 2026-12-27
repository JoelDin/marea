import { CREDITS, parseCoastline } from '@marea/bathymetry';
import { safetyConfig, tidePorts } from '@marea/config';
import {
  GROUND_STATE,
  type Gazetteer,
  type LatLon,
  type Spot,
  bearing,
  compassPoint,
  distanceKm,
  groundState,
} from '@marea/shared';
import { committedGround } from '../ground/committed.ts';
import { type Options, json } from '../ground/raw.ts';
import { coastlineFile } from '../ground/sources.ts';
import { writeData } from '../ground/write.ts';
import { type Candidate, boatCandidates, reachableCoast, shoreCandidates } from './choose.ts';
import { footingOf } from './footing.ts';
import { type Facts, factsOf } from './ground.ts';

/** What kind of place it is. Not part of zSpot, which drops it: shown in the file for whoever reads it. */
type SpotType = 'rockyPoint' | 'beach' | 'port' | 'inlet' | 'island' | 'reef' | 'dropOff' | 'channel';
const TYPE_OF = {
  cape: 'rockyPoint',
  beach: 'beach',
  port: 'port',
  inlet: 'inlet',
  island: 'island',
} as const;

const slug = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
const nearest = <T extends LatLon>(p: LatLon, all: readonly T[]): T =>
  all.reduce((a, b) => (distanceKm(b, p) < distanceKm(a, p) ? b : a));

const RESERVE_KM = 1;

export async function buildSpots(gazetteer: Gazetteer, options: Options): Promise<void> {
  console.log('Spots');
  const ground = committedGround();
  const at = (p: LatLon) => factsOf(ground(p, 0));
  const { places } = gazetteer;
  const towns = places.filter((p) => p.kind === 'town');
  // Where there is no tile there is no sea to score. Counting it as land joins the inland tiles to the coast.
  const coast = reachableCoast((p) => {
    const g = ground(p, 0);
    return !g || groundState(g.coast.state[g.index]!) === GROUND_STATE.land;
  }, towns);
  const footing = footingOf(parseCoastline(json((await coastlineFile(options)).bytes)), towns);
  const candidates = [
    ...shoreCandidates(places, coast, at, footing),
    ...boatCandidates(places, coast.window, at),
  ];

  const closedNear = (p: LatLon): boolean => {
    for (let a = 0; a < 360; a += 15) {
      for (const km of [0.25, 0.5, 0.75, RESERVE_KM]) {
        const north = (km * Math.cos((a * Math.PI) / 180)) / 111.32;
        const east = (km * Math.sin((a * Math.PI) / 180)) / (111.32 * Math.cos((p.lat * Math.PI) / 180));
        const g = ground({ lat: p.lat + north, lon: p.lon + east }, 0);
        if (g && g.coast.state[g.index]! >> 2 !== 0) return true;
      }
    }
    return false;
  };
  const access = (c: Candidate): Spot['access'] => [
    ...(c.mode === 'shore' ? (['unverified'] as const) : (['boatOnly'] as const)),
    ...(c.mode === 'shore' && c.place.kind === 'port' ? (['portRules'] as const) : []),
    ...(closedNear(c) ? (['reserveNearby'] as const) : []),
    ...(c.mode === 'shore' && c.place.kind === 'beach' ? (['beachBathers'] as const) : []),
    ...(c.mode === 'shore' && c.place.kind === 'cape' && c.facts.coast.exposure > safetyConfig().exposedAbove
      ? (['exposedRock'] as const)
      : []),
  ];

  const ports = tidePorts().filter((p) => p.selectable);
  const labels = new Set<string>();
  const ids = new Set<string>();
  const spots: (Spot & { readonly type: SpotType })[] = [];
  const facts = new Map<string, Facts>();
  let repeated = 0;
  for (const c of candidates) {
    const near = nearest(c, towns).name;
    const km = Number(distanceKm(c.place, c).toFixed(1));
    const degrees = bearing(c.place, c);
    const label: Spot['label'] =
      c.feature === null
        ? { kind: 'place', placeId: c.place.id, name: c.place.name }
        : {
            kind: 'relative',
            feature: c.feature,
            nearName: c.place.name,
            distanceKm: km,
            bearing: Math.round(degrees),
          };
    const shown = `${c.place.name}|${near}|${c.feature === null ? '' : `${c.feature}|${km}|${compassPoint(degrees)}`}`;
    if (labels.has(shown)) {
      repeated++;
      continue;
    }
    labels.add(shown);
    const base =
      c.feature === null
        ? `${slug(c.place.name)}-${slug(near)}`
        : `${slug(c.feature)}-${slug(c.place.name).slice(0, 30)}-${Math.round(km * 10)}-${compassPoint(degrees)}`;
    const id =
      base.length >= 3 && !ids.has(base.slice(0, 60))
        ? base.slice(0, 60)
        : `${base.slice(0, 50)}-${c.place.id}`;
    if (ids.has(id)) throw new Error(`two spots would be called ${id}`);
    ids.add(id);
    facts.set(id, c.facts);
    spots.push({
      id,
      mode: c.mode,
      type: c.feature ?? TYPE_OF[c.place.kind as keyof typeof TYPE_OF],
      lat: Number(c.lat.toFixed(5)),
      lon: Number(c.lon.toFixed(5)),
      label,
      near,
      tidePortId: nearest(c, ports).id,
      access: access(c),
    });
  }
  spots.sort((a, b) => a.id.localeCompare(b.id, 'en'));
  if (spots.length < 150 || spots.length > 600) throw new Error(`${spots.length} spots, expected 150 to 600`);
  const count = (key: (s: (typeof spots)[number]) => string) => {
    const n: Record<string, number> = {};
    for (const s of spots) n[key(s)] = (n[key(s)] ?? 0) + 1;
    return JSON.stringify(n);
  };
  console.log(`  ${spots.length} spots, ${repeated} left out for repeating a label`);
  console.log(`  ${count((s) => s.mode)} ${count((s) => s.type)}`);

  const table = <T>(pick: (f: Facts) => T) =>
    Object.fromEntries(spots.map((s) => [s.id, pick(facts.get(s.id)!)]));
  await writeData('spots.json', {
    version: 1,
    attribution: [`NGBE, Instituto Geográfico Nacional, ${gazetteer.licence}`, CREDITS.emodnet, CREDITS.osm],
    areaName: { es: 'Costa de Galicia', gl: 'Costa de Galicia', en: 'Coast of Galicia' },
    spots,
  });
  await writeData('spots-seafloor.json', {
    version: 1,
    attribution: [CREDITS.emodnet, CREDITS.geology],
    spots: table((f) => f.seafloor),
  });
  await writeData('spots-coast.json', {
    version: 1,
    attribution: [CREDITS.osm],
    spots: table((f) => f.coast),
  });
}
