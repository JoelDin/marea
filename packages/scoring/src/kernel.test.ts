import {
  type FishingMode, type GroundInput, type HourVerdict, type SpeciesChoice, type OfficialWarning, SPECIES_IDS, addHours, scoreGridFor, unpackFlags,
} from '@marea/shared'; // prettier-ignore
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { type Cells, gridCells } from './cells.ts';
import { computeHour } from './kernel.ts';
import { orderSpecies } from './orderSpecies.ts';
import { placeAt, safetyAt, speciesFor, verdictAt } from './place.ts';
import { GroundReader, Sea } from './sea.ts';
import { NOW, rng, world } from './testWorld.ts';

/** Thousands of real cases: slow when the machine is busy with other suites. */
vi.setConfig({ testTimeout: 120_000 });

const VIEW = { west: -7.75, south: 43.55, east: -7.05, north: 43.85 };
/** Stated error of the map against scorePlace: the depth table and two roundings. */
const POINTS = 1;

const EXPIRED = -1;
const arrays = (n: number) => ({
  score: new Uint8Array(n),
  confidence: new Uint8Array(n),
  flags: new Uint8Array(n),
  species: new Uint8Array(n),
});

describe('PROPERTY: the map equals scorePlace at the same place and hour', () => {
  const warning: OfficialWarning = {
    id: 'w', source: 'aemet', level: 'orange', type: 'coastal', onset: addHours(NOW, 60), expires: addHours(NOW, 70),
    headline: 'Aviso', areaName: 'A Mariña', areaCodes: [],
    polygon: [[[-7.4, 43], [-7, 43], [-7, 44], [-7.4, 44], [-7.4, 43]]], url: 'https://www.aemet.es/',
  }; // prettier-ignore
  const cases: readonly [string, FishingMode, SpeciesChoice, number, number][] = [
    ['calm, shore, any', 'shore', 'any', 0.35, 11],
    ['calm, shore, lubina', 'shore', 'lubina', 0.35, 13],
    ['calm, boat, any', 'boat', 'any', 0.25, 10],
    ['calm, boat, maragota', 'boat', 'maragota', 0.25, 12],
    ['the real week, shore, abadejo', 'shore', 'abadejo', 1, 11],
    ['calm but expired, shore, any', 'shore', 'any', EXPIRED, 11],
  ];
  // The same calm sea, looked at when its forecast is too old to decide.
  const worlds = new Map<number, Awaited<ReturnType<typeof world>>>();
  beforeAll(async () => {
    for (const waves of [0.25, 0.35, 1]) {
      const data = await world({
        waves,
        wind: waves < 1 ? 0.5 : 1,
        // Holes of every kind: a node that knows nothing of one group, and single hours.
        edit: (v, value, node, t) =>
          (node === 8 && v === 'waveHeight') || (node === 15 && v === 'windSpeed') ||
          (node === 20 && t % 5 === 0) || (node === 27 && v === 'seaTemperature') ? null : value, // prettier-ignore
      });
      data.warnings = { status: 'unavailable', reason: 'upstream', officialUrl: 'https://www.aemet.es/', lastKnown: { fetchedAt: NOW, warnings: [warning] } }; // prettier-ignore
      worlds.set(waves, data);
    }
  });

  for (const [name, mode, species, waves, zoom] of cases) {
    it(name, () => {
      const old = waves === EXPIRED;
      const data = worlds.get(old ? 0.35 : waves)!;
      const now = old ? addHours(NOW, 60) : NOW;
      const query = { species, mode, methods: [], now };
      const sea = new Sea(data, now);
      const grid = scoreGridFor(VIEW, zoom, 'full');
      const level = grid.k >= 17 ? 0 : 1;
      const cells: Cells = gridCells(sea, mode, grid, level);
      const reader = new GroundReader(data, level);
      const random = rng(zoom + 7);
      let scored = 0;
      let allowed = 0;
      let largest = 0;
      for (const h of [-2, -1, 0, 1, 7, 21, 33, 62, 65, 90, 121, 131, 167, 168, 175]) {
        const t = addHours(now, h);
        const out = arrays(cells.count);
        const list = speciesFor(query, t);
        computeHour(cells, t, list, out);
        for (let n = 0; n < 700; n++) {
          const i = Math.floor(random() * cells.count);
          const f = unpackFlags(out.flags[i]!);
          if (f.veto === 'land' || cells.firstVeto[i] === 1) {
            expect(out.score[i]).toBe(255);
            expect(f.notRecommended).toBe(true);
            continue;
          }
          const point = { lat: cells.lat[i]!, lon: cells.lon[i]! };
          const at = reader.seek(point.lat, point.lon);
          if (at < 0) continue;
          const ground: GroundInput = reader.read(at);
          const place = placeAt(sea, point, ground, mode);
          const safety = safetyAt(sea, place, t);
          const verdicts = list.map((id): HourVerdict => verdictAt(sea, place, t, id, safety));
          const best = orderSpecies(verdicts)[0]!;
          const what = `${name} +${h} cell ${i}`;
          expect(f.safety, what).toBe(safety.level);
          expect(f.notRecommended, what).toBe(!best.recommendation.allowed);
          expect(f.veto, what).toBe(best.result.kind === 'vetoed' ? best.result.veto : null);
          // Any species within the error of the best may be the one named.
          const named = verdicts.find((v) => v.result.species === SPECIES_IDS[out.species[i]!])!;
          expect(best.result.score - named.result.score, what).toBeLessThanOrEqual(POINTS);
          if (named.result.kind === 'vetoed') continue;
          scored++;
          if (!f.notRecommended) allowed++;
          largest = Math.max(largest, Math.abs(out.score[i]! - named.result.score));
          expect(Math.abs(out.score[i]! - named.result.score), what).toBeLessThanOrEqual(POINTS);
          expect(Math.abs(out.confidence[i]! - named.result.confidence.value), what).toBeLessThanOrEqual(1);
          expect(f.outOfReach, what).toBe(named.result.outOfReach);
        }
      }
      expect(scored).toBeGreaterThan(1000);
      if (old) expect(allowed).toBe(0);
      else if (waves < 1) expect(allowed).toBeGreaterThan(20);
      expect(largest).toBeLessThanOrEqual(POINTS);
    });
  }
});
