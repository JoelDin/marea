import { FISHING_MODES, SPECIES_IDS } from './species.ts';
import { z, zCivilDate, zHttpsUrl, zLat, zLon } from './zod.ts';

const position = z.tuple([zLon, zLat]);
const ring = z.array(position).check(z.minLength(4));

/**
 * closed: no recreational fishing, index zero, plus a margin of `marginM` around it.
 * restricted: a rule for one mode or gear; a notice, never zero, except the modes in `closedModes`.
 */
export const zZoneProperties = z.object({
  id: z.string().check(z.regex(/^[a-z0-9-]+$/)),
  name: z.string(),
  effect: z.enum(['closed', 'restricted', 'information']),
  closedModes: z.array(z.enum(FISHING_MODES)),
  /** The rule is only about these species; without it, about all. */
  onlySpecies: z.optional(z.array(z.enum(SPECIES_IDS)).check(z.minLength(1))),
  marginM: z.number().check(z.minimum(0), z.maximum(2000)),
  /** Zones drawn along the OpenStreetMap shore are ODbL. */
  derivedFromOsm: z.boolean(),
  legalUrl: zHttpsUrl,
  planUrl: z.nullable(zHttpsUrl),
  /** After this date the plan is shown as "not confirmed"; the closure itself stays. */
  planValidUntil: z.nullable(zCivilDate),
  dateChecked: zCivilDate,
});
export type ZoneProperties = z.infer<typeof zZoneProperties>;
export const zZonesConfig = z.object({
  type: z.literal('FeatureCollection'),
  features: z.array(
    z.object({
      type: z.literal('Feature'),
      properties: zZoneProperties,
      geometry: z.object({ type: z.literal('MultiPolygon'), coordinates: z.array(z.array(ring)) }),
    }),
  ),
});
export type ZonesConfig = z.infer<typeof zZonesConfig>;
