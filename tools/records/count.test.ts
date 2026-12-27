import { GALICIA_BOUNDS, SPECIES_IDS, inBounds, utcMs, zSpeciesRecords } from '@marea/shared';
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { type Observation, countRecords, isUsableLicence, parseGbif, parseObis } from './count.ts';

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const species = [
  { id: 'lubina', scientificName: 'Dicentrarchus labrax' },
  { id: 'pulpo', scientificName: 'Octopus vulgaris' },
] as const;
const seen = (id: string, more: Partial<Observation> = {}): Observation => ({
  id,
  scientificName: 'Octopus vulgaris',
  lat: 42.2301,
  lon: -8.9001,
  uncertaintyM: 10,
  date: utcMs(Date.UTC(2026, 6, 1, 12)),
  licence: 'http://creativecommons.org/licenses/by-nc/4.0/',
  ...more,
});
const count = (list: readonly Observation[]) => countRecords(list, species, GALICIA_BOUNDS);

describe('species records', () => {
  it('reads real answers of both services without who made the observation', () => {
    const obis = parseObis(read('fixtures/obis/occurrence-labrax-galicia.json'));
    const gbif = parseGbif(read('fixtures/gbif/occurrence-labrax-galicia.json'));
    expect(gbif.total).toBe(87);
    for (const page of [obis, gbif]) {
      expect(page.observations.length).toBeGreaterThan(0);
      for (const o of page.observations) {
        expect(Object.keys(o).sort()).toEqual(['date', 'id', 'lat', 'licence', 'lon', 'scientificName', 'uncertaintyM']); // prettier-ignore
        expect(o.scientificName).toBe('Dicentrarchus labrax');
        expect(inBounds(o, GALICIA_BOUNDS)).toBe(true);
      }
    }
  });
  it('refuses an answer of another shape', () => {
    expect(() => parseObis(read('fixtures/obis/error-bad-geometry.json'))).toThrow();
    expect(() => parseObis(read('fixtures/obis/empty-unknown-name.json'))).toThrow();
    expect(() => parseGbif({ count: 1 })).toThrow();
  });
  it('accepts only licences that let the counts be published', () => {
    for (const l of ['CC_BY_4_0', 'CC_BY_NC_4_0', 'CC0_1_0', 'http://creativecommons.org/publicdomain/zero/1.0/', 'http://creativecommons.org/licenses/by/4.0/legalcode', 'https://creativecommons.org/licenses/by-nc/4.0/']) expect(isUsableLicence(l), l).toBe(true); // prettier-ignore
    for (const l of [null, '', 'All rights reserved', 'http://creativecommons.org/licenses/by-nc-nd/4.0/', 'http://creativecommons.org/licenses/by-nc-sa/4.0/']) expect(isUsableLicence(l), String(l)).toBe(false); // prettier-ignore
  });
  it('counts one per species, day and place, and drops blurred positions', () => {
    const r = count([
      seen('a'),
      seen('a'), // the same record from the other service
      seen('b', { lat: 42.2305 }), // a companion at the same dive
      seen('c', { date: utcMs(Date.UTC(2026, 6, 2, 12)) }),
      seen('d', { scientificName: 'Labrus mixtus' }),
      seen('e', { scientificName: 'Dicentrarchus labrax', uncertaintyM: 27_474 }),
      seen('f', { licence: null }),
      seen('g', { lat: 50 }),
    ]);
    expect(r.cells).toEqual([{ south: 42, west: -9, counts: { pulpo: 2 }, allSpecies: 3 }]);
    expect(r).toMatchObject({ used: 3, dropped: { licence: 1, blurred: 1, repeated: 2 } });
  });
  it('the committed file is valid, credits its sources and holds nothing but counts', () => {
    const r = zSpeciesRecords.parse(read('data/v1/species-records.json'));
    expect(r.attribution).toHaveLength(4);
    for (const a of r.attribution) expect(a).toMatch(/https:\/\/.+ \(CC BY-NC 4\.0\)$/);
    expect(r.cells.length).toBeGreaterThan(20);
    for (const c of r.cells) {
      expect(Object.keys(c.counts).every((k) => (SPECIES_IDS as readonly string[]).includes(k))).toBe(true);
      expect(Object.values(c.counts).reduce((a, b) => a + b, 0)).toBeLessThanOrEqual(c.allSpecies);
    }
  });
});
