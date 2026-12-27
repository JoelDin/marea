/**
 * Writes data/v1/species-records.json: how many public observations of each species there are per cell. Information
 * for the sheet; it never changes the index, because records follow people, not fish.
 *
 *   node tools/records/build.ts [--raw folder] [--refresh]
 *
 * Only two sets of citizen observations are used. Trawl and egg surveys, which have far more rows, count hauls and
 * eggs, not fish that somebody met on this coast. See section 6 of docs/research/species.md.
 */
import { speciesConfig } from '@marea/config';
import { type SpeciesRecords, GALICIA_BOUNDS, toCivilDate, utcMs, z, zSpeciesRecords } from '@marea/shared';
import { type Options, type RawFile, rawFile, readOptions } from '../ground/raw.ts';
import { writeData } from '../ground/write.ts';
import { type Observation, OBIS_FIELDS, countRecords, parseGbif, parseObis } from './count.ts';

const SETS = [
  { name: 'iNaturalist', obis: 'eaea291a-1e1d-4382-b86f-ac3cc15b8d5a', gbif: '50c9509d-22c7-4a22-a47d-8c48425ef4a7' },
  { name: 'Observation.org', obis: 'ae3aa69a-bbb1-4951-8d4d-dd8938f0a8be', gbif: '8a863029-f435-446a-821e-275f4f641165' },
] as const; // prettier-ignore
/** Bony fish and cephalopods: the ten species and all those that people note in the same way. */
const TAXA = { fish: 293496, cephalopods: 11707 } as const;
const OBIS_PAGE = 5000;
const GBIF_PAGE = 300;

const { west, south, east, north } = GALICIA_BOUNDS;
const AREA = `POLYGON((${west} ${south},${east} ${south},${east} ${north},${west} ${north},${west} ${south}))`;
const json = (f: { readonly bytes: Buffer }): unknown => JSON.parse(f.bytes.toString('utf8'));

let newest = 0;
async function read<T>(options: Options, name: string, url: string, parse: (body: unknown) => T): Promise<T> {
  const file: RawFile = await rawFile(options, `records/${name}.json`, { url }, (bytes) => {
    parse(json({ bytes }));
  });
  newest = Math.max(newest, file.at);
  return parse(json(file));
}

async function fromObis(options: Options): Promise<Observation[]> {
  const out: Observation[] = [];
  for (const set of SETS) {
    for (const [taxon, id] of Object.entries(TAXA)) {
      let after: string | null = null;
      let rows = 0;
      for (let page = 1; ; page++) {
        const q: URLSearchParams = new URLSearchParams({
          taxonid: String(id), datasetid: set.obis, geometry: AREA, size: String(OBIS_PAGE),
          fields: OBIS_FIELDS.join(), ...(after === null ? {} : { after }),
        }); // prettier-ignore
        const got = await read(options, `obis-${set.name}-${taxon}-${page}`, `https://api.obis.org/v3/occurrence?${q}`, parseObis); // prettier-ignore
        out.push(...got.observations);
        rows += got.rows;
        after = got.last;
        if (rows >= got.total) break;
        if (got.rows === 0) throw new Error(`OBIS stopped at ${rows} of ${got.total} rows`);
      }
    }
  }
  return out;
}

const zMatch = z.object({ usageKey: z.int(), matchType: z.literal('EXACT') });
/** The same two sets, months newer than the copies in OBIS, for the ten species. */
async function fromGbif(options: Options, names: readonly string[]): Promise<Observation[]> {
  const out: Observation[] = [];
  for (const name of names) {
    const slug = name.replace(' ', '-');
    const { usageKey } = await read(options, `gbif-name-${slug}`, `https://api.gbif.org/v1/species/match?${new URLSearchParams({ name, kingdom: 'Animalia', strict: 'true' })}`, (b) => zMatch.parse(b)); // prettier-ignore
    for (let offset = 0; ; offset += GBIF_PAGE) {
      const q = new URLSearchParams({
        taxonKey: String(usageKey), geometry: AREA, hasGeospatialIssue: 'false', occurrenceStatus: 'PRESENT',
        limit: String(GBIF_PAGE), offset: String(offset),
      }); // prettier-ignore
      for (const set of SETS) q.append('datasetKey', set.gbif);
      const got = await read(options, `gbif-${slug}-${offset}`, `https://api.gbif.org/v1/occurrence/search?${q}`, parseGbif); // prettier-ignore
      out.push(...got.observations);
      if (got.end) break;
    }
  }
  return out;
}

const zObisDataset = z.object({
  results: z.array(z.object({ title: z.string(), intellectualrights: z.string() })).check(z.length(1)),
});
const zGbifDataset = z.object({ title: z.string(), license: z.string(), doi: z.string() });
async function attributionOf(options: Options): Promise<string[]> {
  const out: string[] = [];
  for (const set of SETS) {
    const o = await read(options, `obis-set-${set.name}`, `https://api.obis.org/v3/dataset/${set.obis}`, (b) => zObisDataset.parse(b)); // prettier-ignore
    if (!/BY-NC/i.test(o.results[0]!.intellectualrights) && !/Non Commercial/i.test(o.results[0]!.intellectualrights)) {
      throw new Error(`The licence of ${set.name} in OBIS has changed: read it before publishing`);
    }
    out.push(`${o.results[0]!.title}, OBIS, https://obis.org/dataset/${set.obis} (CC BY-NC 4.0)`);
    const g = await read(options, `gbif-set-${set.name}`, `https://api.gbif.org/v1/dataset/${set.gbif}`, (b) => zGbifDataset.parse(b)); // prettier-ignore
    if (!/by-nc\/4\.0/.test(g.license)) {
      throw new Error(`The licence of ${set.name} in GBIF has changed: read it before publishing`);
    }
    out.push(`${g.title}, GBIF.org, https://doi.org/${g.doi} (CC BY-NC 4.0)`);
  }
  return out;
} // prettier-ignore

const options = readOptions();
const species = speciesConfig().species;
const observations = [
  ...(await fromObis(options)),
  ...(await fromGbif(options, species.map((s) => s.scientificName))), // prettier-ignore
];
const attribution = await attributionOf(options);
const { cells, used, dropped } = countRecords(observations, species, GALICIA_BOUNDS);
const records: SpeciesRecords = { version: 1, retrieved: toCivilDate(utcMs(newest)), attribution, cells };
await writeData('species-records.json', zSpeciesRecords.parse(records));
console.log(`  ${observations.length} rows, ${used} used, dropped`, dropped);
for (const s of species) console.log(`  ${s.id}: ${cells.reduce((n, c) => n + (c.counts[s.id] ?? 0), 0)}`);
