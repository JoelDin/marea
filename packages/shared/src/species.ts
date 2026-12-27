import { type Schema, z, zHttpsUrl, zUnit01 } from './zod.ts';

export const SPECIES_IDS = [
  'lubina', 'dorada', 'sargo', 'maragota', 'caballa', 'jurel', 'abadejo', 'congrio', 'calamar', 'pulpo',
] as const; // prettier-ignore
export type SpeciesId = (typeof SPECIES_IDS)[number];
/** 'any' = the best species of those allowed today, always shown with its name. */
export type SpeciesChoice = SpeciesId | 'any';
export const zSpeciesId = z.enum(SPECIES_IDS);
export const zSpeciesChoice = z.enum([...SPECIES_IDS, 'any']);

export const FISHING_MODES = ['shore', 'boat'] as const;
export type FishingMode = (typeof FISHING_MODES)[number];
export const zFishingMode = z.enum(FISHING_MODES);

/** Methods the user can filter by; text at `species.method.<id>`. */
export const METHOD_IDS = [
  'spinning', 'surfcasting', 'float', 'bottom', 'jigging', 'trolling', 'feathers', 'squidJig', 'octopusJig',
] as const; // prettier-ignore
export type MethodId = (typeof METHOD_IDS)[number];

export const FACTOR_IDS = [
  'temperature',
  'tide',
  'current',
  'depth',
  'structure',
  'seabed',
  'swell',
  'wind',
  'light',
  'pressureMoon',
  'chlorophyllFronts',
  'season',
] as const;
export type FactorId = (typeof FACTOR_IDS)[number];

/** A = peer reviewed or official, B = reputable database, C = angling knowledge, J = our judgement. */
const evidence = {
  grade: z.enum(['A', 'B', 'C', 'J']),
  sources: z.array(z.string()),
  note: z.optional(z.string()),
};
const sourced = <T extends z.ZodMiniType>(value: T) => z.object({ value, ...evidence });

const num = z.number();
const positive = z.number().check(z.minimum(0));
const range = z.tuple([num, num]).check(z.refine(([a, b]) => a < b, 'range must grow'));
const speciesWeights = z
  .object(Object.fromEntries(FACTOR_IDS.map((f) => [f, zUnit01])) as Record<FactorId, typeof zUnit01>)
  .check(
    z.refine(
      (w) => Math.abs(Object.values(w).reduce((a, b) => a + b, 0) - 1) < 1e-6,
      'weights must add up to 1',
    ),
  );

export const zSpeciesProfile = z.object({
  id: zSpeciesId,
  scientificName: z.string(),
  aphiaId: z.int(),
  temperatureC: z.object({ tolerated: sourced(range), preferred: sourced(range) }),
  depthM: z.object({ total: sourced(range), anglerUseful: sourced(range) }),
  /** [ideal low, ideal high, upper limit] in m/s. */
  currentMs: sourced(
    z.tuple([positive, positive, positive]).check(z.refine(([a, b, c]) => a < b && b < c, 'must grow')),
  ),
  seabed: sourced(
    z.object({
      rock: zUnit01,
      mixed: zUnit01,
      coarse: zUnit01,
      sand: zUnit01,
      muddySand: zUnit01,
      mud: zUnit01,
    }),
  ),
  swellHsM: sourced(
    z
      .object({ min: positive, idealLow: positive, idealHigh: positive, max: positive })
      .check(
        z.refine((s) => s.min <= s.idealLow && s.idealLow < s.idealHigh && s.idealHigh < s.max, 'must grow'),
      ),
  ),
  /** Wind speed that is still comfortable, speed that ruins it, and a multiplier per direction. */
  wind: sourced(
    z
      .object({
        idealMaxMs: positive,
        limitMs: positive,
        onshore: zUnit01,
        cross: zUnit01,
        offshore: zUnit01,
      })
      .check(z.refine((w) => w.idealMaxMs < w.limitMs, 'must grow')),
  ),
  light: sourced(z.object({ dawn: zUnit01, day: zUnit01, dusk: zUnit01, night: zUnit01 })),
  tide: sourced(z.object({ low: zUnit01, flood: zUnit01, high: zUnit01, ebb: zUnit01 })),
  /** How much the species uses each kind of structure. */
  structure: sourced(z.object({ dropOff: zUnit01, reef: zUnit01, channel: zUnit01, headland: zUnit01 })),
  /** January first, value at mid-month. */
  season: sourced(z.array(zUnit01).check(z.length(12))),
  methods: z.object({ shore: z.array(z.enum(METHOD_IDS)), boat: z.array(z.enum(METHOD_IDS)) }),
  weights: sourced(speciesWeights),
  profileConfidence: z.enum(['high', 'medium', 'low']),
});
export type SpeciesProfile = z.infer<typeof zSpeciesProfile>;

export const zSpeciesConfig = z.object({
  version: z.int(),
  species: z
    .array(zSpeciesProfile)
    .check(
      z.refine(
        (l) => SPECIES_IDS.every((id) => l.filter((s) => s.id === id).length === 1),
        'each species once',
      ),
    ),
  sources: z.record(
    z.string(),
    z.object({
      title: z.string(),
      url: zHttpsUrl,
      grade: z.enum(['A', 'B', 'C']),
      note: z.optional(z.string()),
    }),
  ),
});
export type SpeciesConfig = z.infer<typeof zSpeciesConfig>;

/** Numbers of the scoring method that do not belong to one species. */
export const zScoringConfig = z.object({
  version: z.int(),
  /** Smallest factor value inside the logarithm; keeps contributions finite. */
  factorFloor: z.number().check(z.minimum(0.001), z.maximum(0.1)),
  /** A limiting factor below `threshold` multiplies the whole index by factor/threshold. */
  limiter: z.object({ threshold: zUnit01, factors: z.array(z.enum(FACTOR_IDS)) }),
  shoreReachM: positive,
  /** Boat scores stop here, 12 nautical miles. */
  maxOffshoreKm: z.number().check(z.minimum(1), z.maximum(25)),
  confidence: z.object({
    oceanDistanceKm: z.object({ full: positive, floorAt: positive, floor: zUnit01 }),
    /** For values taken from a cell on the other side of land. */
    acrossLandMultiplier: zUnit01,
    /** For each limiting factor that has no data and could be a bad one. */
    unknownLimitMultiplier: zUnit01,
    enclosedExposure: zUnit01,
    enclosedMultiplier: zUnit01,
    smoothedSeafloorMultiplier: zUnit01,
    approximateTideMultiplier: zUnit01,
    outsideGaliciaMultiplier: zUnit01,
    horizon: z.object({ fullHours: positive, floorAtHours: positive, floor: zUnit01 }),
    age: z.object({ floor: zUnit01 }),
    profile: z.object({ high: zUnit01, medium: zUnit01, low: zUnit01 }),
    bands: z.object({ high: z.int(), medium: z.int() }),
    /** Below this no window or spot is recommended. */
    minimumToRecommend: z.int(),
  }),
  windows: z.object({
    minHours: z.int(),
    maxHours: z.int(),
    /** Points added per hour beyond the first, so equal hours merge into a longer window. */
    lengthBonus: positive,
    /** An hour this far below the best one of the window splits it. */
    maxDrop: positive,
    minGapHours: z.int(),
    /** If the best hour of a day beats its median by less, the day has no clearly better hour. */
    flatDayPoints: positive,
    minimumScore: z.int(),
  }),
  ranking: z.object({ tiePoints: positive, maxSpots: z.int(), minSeparationKm: positive }),
});
export type ScoringConfig = z.infer<typeof zScoringConfig>;

export type SpeciesConfigSchema = Schema<SpeciesConfig>;
