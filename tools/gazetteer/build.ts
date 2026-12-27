import {
  GROUND_CELLS_PER_DEGREE,
  GROUND_STATE,
  type Gazetteer,
  type LatLon,
  type Place,
  distanceKm,
  groundState,
} from '@marea/shared';
import { committedGround } from '../ground/committed.ts';
import { type Options, json, rawFile } from '../ground/raw.ts';
import { writeData } from '../ground/write.ts';
import { HARBOURS_QUERY, OVERPASS_URL, parseHarbours, sameHarbour } from './harbours.ts';
import { type NamedPlace, parseNamedPlaces, placesUrl } from './ngbe.ts';

const PAGE = 1000;

/** Types of the national gazetteer that somebody at the coast may look for, and how far from the sea they count. */
const TYPES: readonly { readonly type: string; readonly kind: Place['kind']; readonly withinKm: number }[] = [
  { type: 'Playa', kind: 'beach', withinKm: 0.5 },
  { type: 'Saliente costero', kind: 'cape', withinKm: 0.5 },
  { type: 'Isla marítima', kind: 'island', withinKm: 0.5 },
  { type: 'Entrante costero y estrecho marítimo', kind: 'inlet', withinKm: 0.5 },
  { type: 'Instalación portuaria', kind: 'port', withinKm: 0.5 },
  { type: 'Municipio', kind: 'town', withinKm: 10 },
  { type: 'Capital de municipio', kind: 'town', withinKm: 10 },
  // Parishes, then hamlets.
  { type: 'Entidad colectiva', kind: 'village', withinKm: 3 },
  { type: 'Entidad singular', kind: 'village', withinKm: 1 },
];
/** Two populated places with one name this near are the same place under two headings. */
const SAME_KM = 1.5;

async function placesOf(options: Options, type: string): Promise<{ places: NamedPlace[]; at: number }> {
  const places = new Map<string, NamedPlace>();
  let at = 0;
  for (let start = 0; ; start += PAGE) {
    const name = `ngbe/${type
      .normalize('NFD')
      .replace(/[^a-zA-Z ]/g, '')
      .replaceAll(' ', '-')
      .toLowerCase()}_${start}.xml`;
    const file = await rawFile(options, name, { url: placesUrl(type, start, PAGE) }, (b) => {
      parseNamedPlaces(b.toString('utf8'));
    });
    at = Math.max(at, file.at);
    const text = file.bytes.toString('utf8');
    for (const p of parseNamedPlaces(text)) places.set(p.id, p);
    if (text.split('<wfs:member>').length - 1 < PAGE) return { places: [...places.values()], at };
  }
}

/** True when a water cell lies within the distance. Looks at every cell nearby, coarser for long distances. */
function waterFinder(): (p: LatLon, km: number) => boolean {
  const ground = committedGround();
  return (p, km) => {
    const level = km > 3 ? 1 : 0;
    const n = GROUND_CELLS_PER_DEGREE[level];
    const east = Math.cos((p.lat * Math.PI) / 180);
    const down = Math.ceil((km / 111.32) * n);
    const across = Math.ceil((km / (111.32 * east)) * n);
    for (let j = -down; j <= down; j++) {
      for (let i = -across; i <= across; i++) {
        if (Math.hypot(j, i * east) * 111.32 > km * n) continue;
        const g = ground({ lat: p.lat + j / n, lon: p.lon + i / n }, level);
        if (g && groundState(g.coast.state[g.index]!) !== GROUND_STATE.land) return true;
      }
    }
    return false;
  };
}

export async function buildGazetteer(options: Options): Promise<Gazetteer> {
  console.log('Gazetteer');
  const nearWater = waterFinder();
  const out: Place[] = [];
  const populated = new Map<string, Place[]>();
  let retrieved = 0;
  for (const { type, kind, withinKm } of TYPES) {
    const { places, at } = await placesOf(options, type);
    retrieved = Math.max(retrieved, at);
    let kept = 0;
    for (const { id, names, lat, lon } of places) {
      const place: Place = { id, name: names[0]!, alt: names.slice(1), kind, lat, lon };
      if (kind === 'town' || kind === 'village') {
        // A municipality and its capital share the point: one entry, found by both names.
        const twin =
          type === 'Capital de municipio'
            ? out.find((o) => o.kind === 'town' && distanceKm(o, place) < 0.1)
            : undefined;
        if (twin) {
          for (const n of names) if (n !== twin.name && !twin.alt.includes(n)) twin.alt.push(n);
          continue;
        }
        if (populated.get(place.name)?.some((o) => distanceKm(o, place) < SAME_KM)) continue;
      }
      if (!nearWater(place, withinKm)) continue;
      out.push(place);
      kept++;
      if (kind === 'town' || kind === 'village') {
        populated.set(place.name, [...(populated.get(place.name) ?? []), place]);
      }
    }
    console.log(`  ${type}: ${kept} of ${places.length}`);
  }
  const file = await rawFile(
    options,
    'osm/harbours.json',
    { url: OVERPASS_URL, body: HARBOURS_QUERY },
    (b) => {
      parseHarbours(json(b));
    },
  );
  retrieved = Math.max(retrieved, file.at);
  const harbours = parseHarbours(json(file.bytes)).filter(
    (h) =>
      nearWater(h, 0.5) &&
      !out.some(
        (o) => o.kind === 'port' && sameHarbour([o.name, ...o.alt], h.names) && distanceKm(o, h) < SAME_KM,
      ),
  );
  for (const { id, names, lat, lon } of harbours)
    out.push({ id, name: names[0]!, alt: names.slice(1), kind: 'port', lat, lon });
  console.log(`  Harbours of OpenStreetMap: ${harbours.length}`);
  out.sort((a, b) => a.name.localeCompare(b.name, 'gl') || a.id.localeCompare(b.id, 'en', { numeric: true }));
  const round = (v: number) => Math.round(v * 1e5) / 1e5;
  const gazetteer: Gazetteer = {
    source: 'NGBE, Instituto Geográfico Nacional; harbours with an id "osm-": OpenStreetMap contributors',
    licence: 'CC BY 4.0 ign.es; harbours of OpenStreetMap: ODbL 1.0',
    retrieved: new Date(retrieved).toISOString().slice(0, 10),
    places: out.map((p) => ({ ...p, lat: round(p.lat), lon: round(p.lon) })),
  };
  await writeData('gazetteer.json', gazetteer);
  return gazetteer;
}
