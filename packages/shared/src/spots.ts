import { SEABED_CLASSES } from './ground.ts';
import { zLocalizedName } from './schemas.ts';
import { type GroundInput } from './scoring.ts';
import { FISHING_MODES } from './species.ts';
import { type DepthBelowLat, type DirectionTowards } from './units.ts';
import { z, zLat, zLon, zUnit01 } from './zod.ts';

export const zPlace = z.object({
  id: z.string(),
  name: z.string(),
  alt: z.array(z.string()),
  kind: z.enum(['beach', 'cape', 'island', 'inlet', 'port', 'town', 'village', 'other']),
  lat: zLat,
  lon: zLon,
});
export type Place = z.infer<typeof zPlace>;
export type Gazetteer = z.infer<typeof zGazetteer>;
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

/** Ground facts of the spots, made at build time so that ranking needs no ground tiles. EMODnet only, CC BY 4.0. */
export const zSpotsSeafloor = z.object({
  version: z.int(),
  attribution: z.array(z.string()),
  spots: z.record(
    z.string(),
    z.object({
      depth: z.nullable(z.number()),
      slopeDeg: z.nullable(z.number()),
      reliefNearM: z.nullable(z.number()),
      reliefWideM: z.nullable(z.number()),
      seabed: z.enum(SEABED_CLASSES),
      smoothed: z.boolean(),
      depthSource: z.enum(['emodnet', 'gebco']),
    }),
  ),
});
export type SpotsSeafloor = z.infer<typeof zSpotsSeafloor>;
/** Derived from OpenStreetMap, ODbL. Never merge it with the file above, on disk or on the wire. */
export const zSpotsCoast = z.object({
  version: z.int(),
  attribution: z.array(z.string()),
  spots: z.record(
    z.string(),
    z.object({
      state: z.enum(['sea', 'drying']),
      zone: z.enum(['none', 'margin', 'closed']),
      shoreDistanceM: z.number(),
      toShore: z.nullable(z.number()),
      exposure: zUnit01,
      headland: z.nullable(zUnit01),
      maskFromDepth: z.boolean(),
    }),
  ),
});
export type SpotsCoast = z.infer<typeof zSpotsCoast>;

export interface SpotWithGround {
  readonly spot: Spot;
  readonly ground: GroundInput;
}
/** Joins the three files in memory. A spot missing from either ground file is left out, never guessed. */
export function joinSpots(
  config: SpotsConfig,
  seafloor: SpotsSeafloor,
  coast: SpotsCoast,
): readonly SpotWithGround[] {
  return config.spots.flatMap((spot) => {
    if (!Object.hasOwn(seafloor.spots, spot.id) || !Object.hasOwn(coast.spots, spot.id)) return [];
    const { smoothed, depth, ...s } = seafloor.spots[spot.id]!;
    const { toShore, ...c } = coast.spots[spot.id]!;
    const ground: GroundInput = {
      ...s,
      ...c,
      depth: depth as DepthBelowLat | null,
      toShore: toShore as DirectionTowards | null,
      smoothedSeafloor: smoothed,
    };
    return [{ spot, ground }];
  });
}
