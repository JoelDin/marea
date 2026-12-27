import { type LatLon, GALICIA_BOUNDS, distanceKm } from '@marea/shared';
import { z } from 'zod/mini';

/** The national gazetteer has quays but lacks most village harbours: Celeiro, Burela, Foz, Malpica, Muros... */
export interface Harbour extends LatLon {
  readonly id: string;
  /** The Galician name first. */
  readonly names: readonly string[];
}

export const OVERPASS_URL = 'https://overpass-api.de/api/interpreter';
const { south, west, north, east } = GALICIA_BOUNDS;
const BOX = `(${south},${west},${north},${east})`;
/** What a harbour may be drawn as. Mountain passes and fords are also called "Porto", so a name is not enough. */
const DRAWN_AS = [
  '["landuse"~"^(harbour|industrial)$"]',
  '["leisure"="marina"]',
  '["seamark:type"="harbour"]',
  '["waterway"="dock"]',
  '["man_made"~"^(pier|quay)$"]',
];
export const HARBOURS_QUERY = `[out:json][timeout:60];(${DRAWN_AS.map(
  (tags) => `nwr["name"~"^(Porto|Puerto) ",i]${tags}${BOX};`,
).join('')});out tags center;`;

const zAnswer = z.object({
  elements: z.array(
    z.object({
      type: z.enum(['node', 'way', 'relation']),
      id: z.number(),
      lat: z.optional(z.number()),
      lon: z.optional(z.number()),
      center: z.optional(z.object({ lat: z.number(), lon: z.number() })),
      tags: z.record(z.string(), z.string()),
    }),
  ),
});

/** Marinas, the large commercial ports, where nobody may go and fish, and a name that says no place. */
const LEFT_OUT =
  /deportiv|n[aá]utico|exterior|mar[ií]timo|pasaxes|^Porto (da Coruña|de Vigo|de Marín|Pesqueiro)$/i;
/** Drawings of one harbour under one name are at most this far apart. */
const SAME_KM = 4;

export const plainName = (name: string): string =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/^puerto /, 'porto ');

/** One entry for each harbour. Of several drawings with one name, an industrial area gives way to the others. */
export function parseHarbours(answer: unknown): Harbour[] {
  const found = zAnswer.parse(answer).elements.flatMap((e) => {
    const lat = e.center?.lat ?? e.lat;
    const lon = e.center?.lon ?? e.lon;
    const names = [e.tags['name:gl'], ...(e.tags['name'] ?? '').split(';'), e.tags['name:es']]
      .map((n) => n?.trim() ?? '')
      .filter((n) => n !== '');
    if (lat === undefined || lon === undefined || names.length === 0) return [];
    if (names.some((n) => LEFT_OUT.test(n)) || !/^(porto|puerto) \S/i.test(names[0]!)) return [];
    const harbour: Harbour = { id: `osm-${e.type[0]}${e.id}`, names: [...new Set(names)], lat, lon };
    return [{ harbour, industrial: e.tags['landuse'] === 'industrial' }];
  });
  found.sort(
    (a, b) => Number(a.industrial) - Number(b.industrial) || a.harbour.id.localeCompare(b.harbour.id, 'en'),
  );
  const out: Harbour[] = [];
  for (const { harbour } of found)
    if (!out.some((o) => sameHarbour(o.names, harbour.names) && distanceKm(o, harbour) < SAME_KM))
      out.push(harbour);
  return out;
}
export const sameHarbour = (a: readonly string[], b: readonly string[]): boolean =>
  a.some((x) => b.some((y) => plainName(x) === plainName(y)));
