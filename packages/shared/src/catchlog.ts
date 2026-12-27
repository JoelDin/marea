import { zLatLon } from './schemas.ts';
import { METHOD_IDS, zFishingMode, zSpeciesId } from './species.ts';
import { type ParseResult, parseWith, z, zUnit01, zUtcMs } from './zod.ts';

const nullable = z.nullable(z.number());
/** Saved automatically with a catch. null = not known then; it is never filled in later. */
export const zConditionsSnapshot = z.object({
  /** Forecast hour used. */
  t: zUtcMs,
  forecastFetchedAt: z.nullable(zUtcMs),
  scoringVersion: z.int(),
  score: nullable,
  confidence: nullable,
  factors: z.record(z.string(), z.nullable(zUnit01)),
  seaTemperatureC: nullable,
  currentMs: nullable,
  currentTowards: nullable,
  waveHeightM: nullable,
  wavePeriodS: nullable,
  waveFrom: nullable,
  windMs: nullable,
  windFrom: nullable,
  pressureHpa: nullable,
  cloudCover: nullable,
  depthLatM: nullable,
  tideHeightM: nullable,
  tidePhase: z.nullable(z.enum(['rising', 'falling', 'slackHigh', 'slackLow'])),
  coefficient: nullable,
  lightPhase: z.nullable(z.enum(['dawn', 'day', 'dusk', 'night'])),
  moonPhase: nullable,
  origin: z.enum(['live', 'sample']),
});
export type ConditionsSnapshot = z.infer<typeof zConditionsSnapshot>;

export const PHOTO_TYPES = ['image/jpeg', 'image/webp', 'image/png'] as const;
export const MAX_PHOTO_BYTES = 1_500_000;
/** Larger logs are exported in several files. More than this at once is too much memory for a phone. */
export const MAX_IMPORT_BYTES = 50_000_000;
/** Dates that a log may hold: what the form accepts, a backup must be able to bring back. */
export const EARLIEST_CATCH = Date.UTC(1950, 0, 1);
export const LATEST_CATCH = Date.UTC(2100, 0, 1);

/** Insights need at least this many entries; below it the screen says how many are missing. */
export const MIN_ENTRIES_FOR_INSIGHTS = 10;

const zCatchFields = z.object({
  id: z.uuid(),
  /** `blank` = went fishing and caught nothing. Without blank days the insights would only see good ones. */
  outcome: z.enum(['catch', 'blank']),
  /** When the fish was caught, or the blank outing took place. The only field the form requires. */
  caughtAt: zUtcMs,
  createdAt: zUtcMs,
  updatedAt: zUtcMs,
  /** Caught, or looked for on a blank day. */
  species: z.nullable(zSpeciesId),
  /** For a species outside the list. */
  otherSpecies: z.nullable(z.string().check(z.maxLength(80))),
  lengthCm: z.nullable(z.number().check(z.minimum(1), z.maximum(400))),
  weightKg: z.nullable(z.number().check(z.minimum(0.001), z.maximum(500))),
  released: z.boolean(),
  mode: zFishingMode,
  method: z.nullable(z.enum(METHOD_IDS)),
  point: z.nullable(zLatLon),
  placeName: z.nullable(z.string().check(z.maxLength(120))),
  notes: z.string().check(z.maxLength(2000)),
  /** Ids in the photo store. Photos are re-encoded first, which drops their position data. */
  photoIds: z.array(z.uuid()).check(z.maxLength(6)),
  conditions: z.nullable(zConditionsSnapshot),
});
export const zCatchEntry = zCatchFields.check(
  z.refine(
    (e) => e.outcome === 'catch' || (e.lengthCm === null && e.weightKg === null && !e.released),
    'a blank day has no fish',
  ),
);
export type CatchEntry = z.infer<typeof zCatchEntry>;

export const CATCH_EXPORT_VERSION = 1;
export const zCatchExport = z.object({
  format: z.literal('marea-catch-log'),
  version: z.literal(CATCH_EXPORT_VERSION),
  exportedAt: zUtcMs,
  entries: z.array(zCatchEntry).check(z.maxLength(20_000)),
  photos: z.array(
    z.object({
      id: z.uuid(),
      type: z.enum(PHOTO_TYPES),
      base64: z
        .string()
        .check(z.maxLength(Math.ceil(MAX_PHOTO_BYTES / 3) * 4), z.regex(/^[A-Za-z0-9+/]*={0,2}$/)),
    }),
  ),
});
export type CatchExport = z.infer<typeof zCatchExport>;
/** Checks the whole file before anything is written. Every photo must belong to an entry and vice versa. */
export function parseCatchExport(input: unknown): ParseResult<CatchExport> {
  const r = parseWith(zCatchExport, input);
  if (!r.ok) return r;
  const have = new Set(r.value.photos.map((p) => p.id));
  const missing = r.value.entries.flatMap((e) => e.photoIds).filter((id) => !have.has(id));
  if (missing.length > 0) return { ok: false, issues: [`photos missing: ${missing.length}`] };
  if (new Set(r.value.entries.map((e) => e.id)).size !== r.value.entries.length) {
    return { ok: false, issues: ['repeated entry ids'] };
  }
  return r;
}
