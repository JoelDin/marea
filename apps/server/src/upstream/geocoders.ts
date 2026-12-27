import {
  type GeocodeAnswer,
  type LatLon,
  type Schema,
  EUROPE_BOUNDS,
  distanceKm,
  inBounds,
  parseWith,
  z,
  zLat,
  zLon,
} from '@marea/shared';
import { ServiceError } from './errors.ts';
import { type Upstream } from './http.ts';

type Place = GeocodeAnswer['results'][number];
const LIMIT = 10;
const cut = (s: string) => s.slice(0, 200);
const text = z.optional(z.string());

const zPhoton = z.object({
  features: z.array(
    z.object({
      geometry: z.object({ coordinates: z.tuple([z.number(), z.number()]) }),
      properties: z.object({
        name: text,
        osm_key: text,
        osm_value: text,
        city: text,
        county: text,
        state: text,
        country: text,
      }),
    }),
  ),
});
type Photon = z.infer<typeof zPhoton>;

/** Removes repeats: the same name within 500 m is the same place drawn twice. */
const distinct = (places: readonly Place[]): Place[] =>
  places
    .filter((p, i) => !places.slice(0, i).some((q) => q.name === p.name && distanceKm(p, q) < 0.5))
    .slice(0, LIMIT);
const describe = (name: string, parts: readonly (string | undefined)[]): string =>
  cut([...new Set(parts.filter((x): x is string => !!x && x !== name))].join(', '));

export function readPhoton(json: unknown): Place[] {
  const r = parseWith(zPhoton as Schema<Photon>, json);
  if (!r.ok) throw new ServiceError('upstreamInvalid', `Photon: ${r.issues[0] ?? ''}`);
  return distinct(
    r.value.features.flatMap(({ geometry, properties: p }) => {
      const [lon, lat] = geometry.coordinates;
      // Stations share the name of their village and come first in its place.
      const station =
        p.osm_key === 'railway' || p.osm_value === 'bus_stop' || p.osm_value === 'train_station';
      if (!p.name || station || !inBounds({ lat, lon }, EUROPE_BOUNDS)) return [];
      return [
        {
          name: cut(p.name),
          detail: describe(p.name, [p.city, p.county, p.state, p.country]),
          lat,
          lon,
          source: 'photon' as const,
        },
      ];
    }),
  );
}
export async function searchPhoton(upstream: Upstream, q: string, near: LatLon): Promise<Place[]> {
  const answer = await upstream.request({
    source: 'photon',
    path: '/api/',
    query: new URLSearchParams({ q, limit: '15', lat: String(near.lat), lon: String(near.lon) }),
  });
  return readPhoton(answer.json());
}

/** `results` is absent when nothing is found. */
const zOpenMeteo = z.object({
  generationtime_ms: z.number(),
  results: z.optional(
    z.array(
      z.object({
        name: z.string(),
        latitude: zLat,
        longitude: zLon,
        country: text,
        admin1: text,
        admin2: text,
        admin3: text,
      }),
    ),
  ),
});
type OpenMeteoPlaces = z.infer<typeof zOpenMeteo>;

export function readOpenMeteoPlaces(json: unknown): Place[] {
  const r = parseWith(zOpenMeteo as Schema<OpenMeteoPlaces>, json);
  if (!r.ok) throw new ServiceError('upstreamInvalid', `Open-Meteo geocoding: ${r.issues[0] ?? ''}`);
  return distinct(
    (r.value.results ?? []).flatMap((p) => {
      const at = { lat: p.latitude, lon: p.longitude };
      if (!inBounds(at, EUROPE_BOUNDS)) return [];
      const detail = describe(p.name, [p.admin3, p.admin2, p.admin1, p.country]);
      return [{ name: cut(p.name), detail, ...at, source: 'openMeteo' as const }];
    }),
  );
}
export async function searchOpenMeteo(upstream: Upstream, q: string): Promise<Place[]> {
  const answer = await upstream.request({
    source: 'openMeteoGeocoding',
    path: '/v1/search',
    query: new URLSearchParams({ name: q, count: '10', language: 'es' }),
  });
  return readOpenMeteoPlaces(answer.json());
}
