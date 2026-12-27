import { type ForecastTileId, type GroundTileId } from './geo.ts';
import { zLatLon } from './schemas.ts';
import { z, zCivilDate, zUtcMs } from './zod.ts';

/** Every route of the server. Paths are built here and nowhere else. All are GET. */
export const API = {
  meta: () => '/api/v1/meta',
  /** Binary, forecast.ts. */
  forecast: (id: ForecastTileId) => `/api/v1/forecast/${id}.bin`,
  /** JSON, zTideSeries. `from` is a UTC day, days 1 to 31. */
  tidePort: (portId: number, from: string, days: number) =>
    `/api/v1/tides/port/${portId}?from=${from}&days=${days}`,
  /** JSON, zTideSeries of kind model, for the node "row_col". */
  tideModel: (row: number, col: number) => `/api/v1/tides/model/${row}_${col}`,
  /** JSON, zWarningsReport for all Galicia. */
  warnings: () => '/api/v1/warnings',
  /** JSON, zSatelliteTile. */
  satellite: (id: ForecastTileId) => `/api/v1/satellite/${id}`,
  /** JSON, zGeocodeAnswer. */
  geocode: (q: string, nearLat: number, nearLon: number) =>
    `/api/v1/geocode?${new URLSearchParams({ q, lat: nearLat.toFixed(1), lon: nearLon.toFixed(1) }).toString()}`,
  /** Binary, ground.ts. Committed files for Galicia, built on demand elsewhere. */
  seafloor: (id: GroundTileId) => `/tiles/v1/seafloor/${id}.bin`,
  coast: (id: GroundTileId) => `/tiles/v1/coast/${id}.bin`,
  /**
   * Committed JSON: zSpotsConfig, zSpotsSeafloor, zSpotsCoast, zGazetteer and zSpeciesRecords. The ground facts
   * of the spots come in two files because EMODnet and OpenStreetMap data have different licences.
   */
  spots: () => '/data/v1/spots.json',
  spotsSeafloor: () => '/data/v1/spots-seafloor.json',
  spotsCoast: () => '/data/v1/spots-coast.json',
  gazetteer: () => '/data/v1/gazetteer.json',
  speciesRecords: () => '/data/v1/species-records.json',
} as const;

/** Age of the copy served, in seconds, and how it was obtained. Sent with every data answer. */
export const HEADER_AGE = 'x-marea-age';
export const HEADER_CACHE = 'x-marea-cache';
export type CacheOutcome = 'hit' | 'stale' | 'miss' | 'sample';

export const zMeta = z.object({
  version: z.string(),
  mode: z.enum(['live', 'demo', 'mock']),
  now: zUtcMs,
  /** Set in demo and mock modes: the client uses this as its clock, because the samples are from that day. */
  fixedNow: z.nullable(zUtcMs),
  /**
   * TileJSON of the base map: OpenFreeMap, or `/basemap/tiles.json` in mock mode so that tests stay offline. The
   * style, letters and symbols are our own files under `/map/` and are the same in both.
   */
  basemapTiles: z.string().check(z.regex(/^(https:\/\/|\/)[^\s]+$/)),
  /** True while the daily Open-Meteo ceiling is reached. */
  budgetExhausted: z.boolean(),
});
export type Meta = z.infer<typeof zMeta>;

/** Counts of public records per 0.25 degree cell. Information only: they never change the index. */
export const zSpeciesRecords = z.object({
  version: z.int(),
  retrieved: zCivilDate,
  attribution: z.array(z.string()),
  cells: z.array(
    z.object({
      south: z.number(),
      west: z.number(),
      counts: z.record(z.string(), z.int()),
      allSpecies: z.int(),
    }),
  ),
});
export type SpeciesRecords = z.infer<typeof zSpeciesRecords>;

const zNodeSatellite = z.object({
  row: z.int(),
  col: z.int(),
  chlorophyll: z.nullable(z.number()),
  chlorophyllDate: z.nullable(zUtcMs),
  /** Steepest sea temperature change nearby, degC per km. */
  front: z.nullable(z.number()),
  frontDate: z.nullable(zUtcMs),
});
export const zSatelliteTile = z.object({
  id: z.string(),
  fetchedAt: zUtcMs,
  nodes: z.array(zNodeSatellite),
  attribution: z.array(z.string()),
  origin: z.enum(['live', 'sample']),
});
export type SatelliteTile = z.infer<typeof zSatelliteTile>;

export const zGeocodeAnswer = z.object({
  results: z
    .array(
      z.object({
        name: z.string().check(z.maxLength(200)),
        detail: z.string().check(z.maxLength(200)),
        ...zLatLon.shape,
        source: z.enum(['photon', 'openMeteo']),
      }),
    )
    .check(z.maxLength(10)),
});
export type GeocodeAnswer = z.infer<typeof zGeocodeAnswer>;
