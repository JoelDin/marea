import { zLocalizedName } from './schemas.ts';
import { type LevelAboveLat, type LevelAboveMsl, type UtcMs } from './units.ts';
import { z, zCivilDate, zLat, zLon, zUtcMs } from './zod.ts';

export const zTidePort = z.object({
  /** MeteoGalicia idPorto. */
  id: z.int(),
  name: zLocalizedName,
  lat: zLat,
  lon: zLon,
  /** Mean sea level above hydrographic zero, metres. */
  mslAboveLat: z.number(),
  mslSource: z.enum(['official', 'meteogaliciaMean']),
  /** Divisor of the smoothed range that gives the coefficient, metres. */
  coefficientUnit: z.nullable(z.number()),
  /** False for ports outside Galicia: known, never assigned automatically. */
  selectable: z.boolean(),
});
export type TidePort = z.infer<typeof zTidePort>;
export const zTidePortsConfig = z.object({
  version: z.int(),
  dateChecked: zCivilDate,
  ports: z.array(zTidePort),
});
export type TidePortsConfig = z.infer<typeof zTidePortsConfig>;

const zTurn = z.object({ t: zUtcMs, kind: z.enum(['high', 'low']), height: z.number() });

/**
 * Turning points in time order, highs and lows alternating, reaching at least one turn beyond both ends of
 * the requested period so that every instant lies between two of them.
 */
export const zTideSeries = z.object({
  source: z.discriminatedUnion('kind', [
    z.object({ kind: z.literal('port'), portId: z.int() }),
    /** Derived from the ocean model: always labelled "approximate", never gives a coefficient. */
    z.object({
      kind: z.literal('model'),
      lat: zLat,
      lon: zLon,
      /** Minutes added to the model times. */
      shiftMinutes: z.number(),
      shiftSource: z.enum(['calibrated', 'default']),
    }),
  ]),
  /** lat: heights above LAT / hydrographic zero. msl: above local mean sea level, offset to LAT unknown. */
  datum: z.enum(['lat', 'msl']),
  turns: z
    .array(zTurn)
    .check(
      z.refine(
        (l) => l.every((x, i) => i === 0 || (x.t > l[i - 1]!.t && x.kind !== l[i - 1]!.kind)),
        'turns must grow in time and alternate',
      ),
    ),
  from: zUtcMs,
  to: zUtcMs,
  fetchedAt: zUtcMs,
  origin: z.enum(['live', 'sample']),
});
export type TideSeries = z.infer<typeof zTideSeries>;
export type TideTurn = TideSeries['turns'][number];

export type TidePhase = 'rising' | 'falling' | 'slackHigh' | 'slackLow';
export interface TideMoment {
  readonly t: UtcMs;
  /** Branded by the datum of the series. */
  readonly level:
    | { readonly datum: 'lat'; readonly height: LevelAboveLat }
    | { readonly datum: 'msl'; readonly height: LevelAboveMsl };
  readonly phase: TidePhase;
  /** 0 = low, 0.25 = mid-flood, 0.5 = high, 0.75 = mid-ebb. */
  readonly cycle: number;
  readonly previous: TideTurn;
  readonly next: TideTurn;
  /** Metres per hour, positive while rising. */
  readonly rate: number;
  /** Height between the two turns around t. */
  readonly rangeM: number;
}
export interface TideCoefficient {
  /** Rounded to the nearest 5 and always shown with "≈". */
  readonly value: number;
  readonly band: 'veryNeap' | 'neap' | 'spring' | 'verySpring';
  readonly rangeM: number;
}
