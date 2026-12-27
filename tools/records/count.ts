/** Public observations of fish, counted per 0.25 degree cell. Pure; `build.ts` downloads and writes. */
import {
  type Bounds,
  type SpeciesId,
  type SpeciesRecords,
  type UtcMs,
  inBounds,
  toCivilDate,
  utcMs,
  z,
} from '@marea/shared';

/**
 * What is kept of a record. Who saw the fish is not here on purpose: it is never asked for where the service lets
 * us choose the fields, and dropped on reading where it does not.
 */
export interface Observation {
  /** The same in OBIS and GBIF, which share these datasets. */
  readonly id: string;
  readonly scientificName: string;
  readonly lat: number;
  readonly lon: number;
  /** null = the record does not say. */
  readonly uncertaintyM: number | null;
  readonly date: UtcMs | null;
  readonly licence: string | null;
}

export const OBIS_FIELDS = [
  'id', 'occurrenceID', 'species', 'decimalLatitude', 'decimalLongitude', 'coordinateUncertaintyInMeters',
  'date_mid', 'license', 'absence',
] as const; // prettier-ignore
const zObis = z.object({
  /** An answer with an error can also say "0 records", even with HTTP 200. */
  error: z.optional(z.unknown()),
  total: z.int(),
  results: z.array(
    z.object({
      id: z.string(),
      occurrenceID: z.optional(z.string()),
      species: z.optional(z.string()),
      decimalLatitude: z.number(),
      decimalLongitude: z.number(),
      coordinateUncertaintyInMeters: z.optional(z.nullable(z.number())),
      date_mid: z.optional(z.nullable(z.number())),
      license: z.optional(z.nullable(z.string())),
      absence: z.optional(z.boolean()),
    }),
  ),
});
export interface Page {
  readonly total: number;
  readonly rows: number;
  /** For the next page. */
  readonly last: string | null;
  readonly observations: readonly Observation[];
}
export function parseObis(body: unknown): Page {
  const { error, total, results } = zObis.parse(body);
  if (error !== undefined) throw new Error(`OBIS: ${JSON.stringify(error)}`);
  const observations = results.flatMap((r): Observation[] =>
    r.absence || !r.species
      ? []
      : [
          {
            id: r.occurrenceID ?? r.id,
            scientificName: r.species,
            lat: r.decimalLatitude,
            lon: r.decimalLongitude,
            uncertaintyM: r.coordinateUncertaintyInMeters ?? null,
            date: typeof r.date_mid === 'number' ? utcMs(r.date_mid) : null,
            licence: r.license ?? null,
          },
        ],
  );
  return { total, rows: results.length, last: results.at(-1)?.id ?? null, observations };
}

const zGbif = z.object({
  count: z.int(),
  endOfRecords: z.boolean(),
  results: z.array(
    z.object({
      key: z.number(),
      occurrenceID: z.optional(z.string()),
      species: z.optional(z.string()),
      decimalLatitude: z.number(),
      decimalLongitude: z.number(),
      coordinateUncertaintyInMeters: z.optional(z.number()),
      eventDate: z.optional(z.string()),
      license: z.optional(z.string()),
    }),
  ),
});
export function parseGbif(body: unknown): Page & { readonly end: boolean } {
  const { count, endOfRecords, results } = zGbif.parse(body);
  const observations = results.flatMap((r): Observation[] => {
    if (!r.species) return [];
    // "2026-04-26T10:31" or "2026-04-26/2026-04-27": the day is enough.
    const day = /^\d{4}-\d{2}-\d{2}/.exec(r.eventDate ?? '')?.[0];
    return [
      {
        id: r.occurrenceID ?? `gbif ${r.key}`,
        scientificName: r.species,
        lat: r.decimalLatitude,
        lon: r.decimalLongitude,
        uncertaintyM: r.coordinateUncertaintyInMeters ?? null,
        date: day ? utcMs(Date.parse(`${day}T12:00:00Z`)) : null,
        licence: r.license ?? null,
      },
    ];
  });
  return { total: count, rows: results.length, last: null, end: endOfRecords, observations };
}

/** CC0, CC BY and CC BY-NC. Not "no derivatives", and not a record that gives no licence. */
export function isUsableLicence(licence: string | null): boolean {
  if (!licence) return false;
  const l = licence.toLowerCase().replaceAll('_', '-');
  if (/publicdomain\/(zero|mark)|\bcc0/.test(l)) return true;
  return /(licenses\/|cc-)by(-nc)?(\/|-4|$)/.test(l);
}

export const MAX_UNCERTAINTY_M = 10_000;
const CELL_DEG = 0.25;
/** Two decimals, about 1 km: ten people at one dive site on one day are one observation. */
const SAME_PLACE = 100;

export interface Counted {
  readonly cells: SpeciesRecords['cells'];
  readonly used: number;
  readonly dropped: { readonly licence: number; readonly blurred: number; readonly repeated: number };
}
export function countRecords(
  all: readonly Observation[],
  species: readonly { readonly id: SpeciesId; readonly scientificName: string }[],
  area: Bounds,
): Counted {
  const idOf = new Map(species.map((s) => [s.scientificName, s.id]));
  const dropped = { licence: 0, blurred: 0, repeated: 0 };
  const ids = new Set<string>();
  const seen = new Set<string>();
  const cells = new Map<string, { south: number; west: number; counts: Partial<Record<SpeciesId, number>>; allSpecies: number }>(); // prettier-ignore
  let used = 0;
  for (const o of all) {
    if (!inBounds(o, area)) continue;
    if (!isUsableLicence(o.licence)) dropped.licence++;
    else if (o.uncertaintyM !== null && o.uncertaintyM > MAX_UNCERTAINTY_M) dropped.blurred++;
    else {
      const day = o.date === null ? 'no date' : toCivilDate(o.date);
      const place = `${Math.floor(o.lat * SAME_PLACE)} ${Math.floor(o.lon * SAME_PLACE)}`;
      const same = `${o.scientificName} ${day} ${place}`;
      if (ids.has(o.id) || seen.has(same)) {
        dropped.repeated++;
        continue;
      }
      ids.add(o.id);
      seen.add(same);
      used++;
      const south = Math.floor(o.lat / CELL_DEG) * CELL_DEG;
      const west = Math.floor(o.lon / CELL_DEG) * CELL_DEG;
      const key = `${south} ${west}`;
      const cell = cells.get(key) ?? { south, west, counts: {}, allSpecies: 0 };
      cell.allSpecies++;
      const id = idOf.get(o.scientificName);
      if (id) cell.counts[id] = (cell.counts[id] ?? 0) + 1;
      cells.set(key, cell);
    }
  }
  return {
    cells: [...cells.values()]
      .sort((a, b) => a.south - b.south || a.west - b.west)
      .map((c) => ({ ...c, counts: Object.fromEntries(Object.entries(c.counts).sort()) })),
    used,
    dropped,
  };
}
