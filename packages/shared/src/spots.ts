import { zLocalizedName } from './schemas.ts';
import { FISHING_MODES } from './species.ts';
import { z, zLat, zLon } from './zod.ts';

export const zPlace = z.object({
  id: z.string(),
  name: z.string(),
  alt: z.array(z.string()),
  kind: z.enum(['beach', 'cape', 'island', 'inlet', 'port', 'town', 'village', 'other']),
  lat: zLat,
  lon: zLon,
});
export type Place = z.infer<typeof zPlace>;
export const zGazetteer = z.object({
  source: z.string(),
  licence: z.string(),
  retrieved: z.string(),
  places: z.array(zPlace),
});

/** A candidate made at build time from real names and real relief. It says nothing about catches or access. */
export const zSpot = z.object({
  id: z.string().check(z.regex(/^[a-z0-9-]{3,60}$/)),
  mode: z.enum(FISHING_MODES),
  /** Sea cell that is scored. */
  lat: zLat,
  lon: zLon,
  label: z.discriminatedUnion('kind', [
    /** On a named beach, cape, inlet or port. */
    z.object({ kind: z.literal('place'), placeId: z.string(), name: z.string() }),
    /** "Relieve a 2,1 km al NO de Cabo Ortegal": built from `app.spot.<feature>`, never an invented name. */
    z.object({
      kind: z.literal('relative'),
      feature: z.enum(['reef', 'dropOff', 'channel']),
      nearName: z.string(),
      distanceKm: z.number(),
      /** Degrees from the named place to the spot. */
      bearing: z.number(),
    }),
  ]),
  /** Nearest town or village, to tell equal names apart. */
  near: z.nullable(z.string()),
  tidePortId: z.int(),
  /** Keys under `app.access.`: all shore spots carry `unverified`. */
  access: z.array(
    z.enum(['unverified', 'portRules', 'reserveNearby', 'beachBathers', 'exposedRock', 'boatOnly']),
  ),
});
export type Spot = z.infer<typeof zSpot>;
export const zSpotsConfig = z.object({
  version: z.int(),
  attribution: z.array(z.string()),
  spots: z.array(zSpot),
  areaName: zLocalizedName,
});
export type SpotsConfig = z.infer<typeof zSpotsConfig>;
