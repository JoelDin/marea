import {
  type Gazetteer,
  type GeocodeAnswer,
  type LatLon,
  type Place,
  GALICIA_BOUNDS,
  distanceKm,
  inBounds,
} from '@marea/shared';

const COMBINING = /[\u0300-\u036f]/g;
const LINKS = new Set(['de', 'do', 'da', 'dos', 'das', 'del', 'des', 'd']);
const ARTICLES = new Set(['a', 'o', 'as', 'os', 'el', 'la', 'los', 'las', 'the']);

/** Spanish names that the official Galician list does not hold, and words that mean the same. */
const SAME: Readonly<Record<string, string>> = {
  praia: 'playa', beach: 'playa', cape: 'cabo', porto: 'puerto', port: 'puerto',
  illa: 'isla', illas: 'isla', islas: 'isla', island: 'isla', islands: 'isla',
  arosa: 'arousa', barquero: 'barqueiro', bayona: 'baiona', catedrales: 'catedrais', cillero: 'celeiro',
  ciprian: 'cibrao', finisterre: 'fisterra', guardia: 'guarda', jove: 'xove', lage: 'laxe', mugia: 'muxia',
  noya: 'noia', ortiguera: 'ortigueira', puebla: 'pobra', puentedeume: 'pontedeume', rianjo: 'rianxo',
  riveira: 'ribeira', sangenjo: 'sanxenxo', toja: 'toxa', villagarcia: 'vilagarcia', villanueva: 'vilanova',
  vivero: 'viveiro',
}; // prettier-ignore

/**
 * Letters as people type them on a cold beach: no accents, no hyphens, and "Praia do Rostro" is the same as
 * "Playa de Rostro". Words that only join others are dropped, except when nothing else is left.
 */
export function words(text: string): string[] {
  const all = text
    .normalize('NFD')
    .replace(COMBINING, '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((w) => SAME[w] ?? w);
  const kept = all.filter((w) => !LINKS.has(w) && !ARTICLES.has(w));
  return kept.length > 0 ? kept : all;
}

/** Words that say what a place is, not which one: "esteiro" must find "Praia de Esteiro" as well as "Esteiro". */
const KINDS = new Set(['playa', 'cabo', 'punta', 'puerto', 'ensenada', 'ria', 'isla', 'illote', 'muelle']);
const proper = (name: readonly string[]): readonly string[] => {
  const own = name.filter((w) => !KINDS.has(w));
  return own.length > 0 ? own : name;
};

export interface Hit {
  readonly key: string;
  readonly name: string;
  readonly kind: Place['kind'] | null;
  /** Nearest town, or what the online service says of the place. */
  readonly near: string | null;
  readonly point: LatLon;
  readonly km: number;
}
interface Entry {
  readonly place: Place;
  readonly names: readonly (readonly string[])[];
}
export interface PlaceIndex {
  readonly entries: readonly Entry[];
  readonly towns: readonly Place[];
}
export const indexPlaces = (g: Gazetteer): PlaceIndex => ({
  entries: g.places.map((place) => ({ place, names: [place.name, ...place.alt].map(words) })),
  towns: g.places.filter((p) => p.kind === 'town'),
});

/** 0 = no match. Whole name, then beginning, then every word somewhere. */
function fit(query: readonly string[], name: readonly string[]): number {
  if (query.length === 0 || name.length === 0) return 0;
  const every = query.every((q, i) =>
    // Only the word being typed may be incomplete.
    name.some((n) => (i === query.length - 1 ? n.startsWith(q) : n === q)),
  );
  if (!every) return 0;
  const own = proper(name);
  const asked = proper(query);
  if (asked.join(' ') === own.join(' ')) return 3;
  return own[0]!.startsWith(asked[0]!) ? 2 : 1;
}
export function nearestTown(towns: readonly Place[], p: LatLon): string | null {
  let best: { readonly name: string; readonly km: number } | null = null;
  for (const t of towns) {
    const km = distanceKm(p, t);
    if (!best || km < best.km) best = { name: t.name, km };
  }
  return best && best.km < 30 ? best.name : null;
}
const WEIGHT: Record<Place['kind'], number> = {
  port: 12, beach: 12, cape: 11, town: 14, island: 10, inlet: 9, village: 2, other: 0,
}; // prettier-ignore

const toHit = (index: PlaceIndex, place: Place, km: number): Hit => ({
  key: place.id,
  name: place.name,
  kind: place.kind,
  near: place.kind === 'town' ? null : nearestTown(index.towns, place),
  point: { lat: place.lat, lon: place.lon },
  km,
});

export function searchPlaces(index: PlaceIndex, text: string, near: LatLon, limit = 8): Hit[] {
  const typed = words(text);
  // "finist" is on its way to "finisterre", which is Fisterra.
  const last = typed.at(-1) ?? '';
  const guess = last.length > 3 ? Object.keys(SAME).filter((k) => k.startsWith(last)) : [];
  const queries = [typed, ...guess.map((k) => [...typed.slice(0, -1), SAME[k]!])];
  const found: { place: Place; value: number; km: number }[] = [];
  for (const { place, names } of index.entries) {
    const f = Math.max(0, ...names.flatMap((n) => queries.map((q) => fit(q, n))));
    if (f === 0) continue;
    const km = distanceKm(near, place);
    // Closeness decides between names that fit alike: there are eleven beaches called Area Grande.
    found.push({ place, km, value: f * 20 + WEIGHT[place.kind] - Math.min(15, km / 8) });
  }
  return found
    .sort((a, b) => b.value - a.value)
    .slice(0, limit)
    .map(({ place, km }) => toHit(index, place, km));
}
/** Something to choose before typing anything: the places people fish at or start from, nearest first. */
export function nearbyPlaces(index: PlaceIndex, near: LatLon, limit = 6): Hit[] {
  return index.entries
    .filter(({ place }) => ['port', 'beach', 'cape', 'town'].includes(place.kind))
    .map(({ place }) => ({ place, km: distanceKm(near, place) }))
    .sort((a, b) => a.km - b.km)
    .slice(0, limit)
    .map(({ place, km }) => toHit(index, place, km));
}
/** Online places not already listed: same name within 2 km is the same place. */
export function onlineHits(answer: GeocodeAnswer, own: readonly Hit[], near: LatLon): Hit[] {
  const out: Hit[] = [];
  // Galicia first: a street in Madrid is never looked for before a village on this coast.
  const away = (r: LatLon) => (inBounds(r, GALICIA_BOUNDS) ? 0 : 1);
  for (const r of [...answer.results].sort((a, b) => away(a) - away(b))) {
    const point = { lat: r.lat, lon: r.lon };
    const name = words(r.name).join(' ');
    if ([...own, ...out].some((h) => distanceKm(h.point, point) < 2 && words(h.name).join(' ') === name))
      continue;
    out.push({
      key: `online ${r.lat} ${r.lon} ${r.name}`,
      name: r.name.slice(0, 120),
      kind: null,
      near: r.detail || null,
      point,
      km: distanceKm(near, point),
    });
  }
  return out;
}
