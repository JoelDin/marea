/** Answers that must never be given, tried on the real coast with the real week, calmed or worsened. */
import { safetyConfig, speciesConfig, speciesProfile, zones } from '@marea/config';
import {
  type FishingMode, type ForecastVariable, type GroundInput, type LatLon, type RankCandidate, type ScoreQuery,
  type HourInput, type SpeciesChoice, type SpeciesId, type UtcMs, FACTOR_IDS, HOUR, SPECIES_IDS, addHours, depthBelowLat, directionFrom, distanceKm,
  floorHour, parseInstant, scoreGridFor, unpackFlags,
} from '@marea/shared'; // prettier-ignore
import { insidePolygon } from '@marea/safety';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { answerPoint, answerRank, groundNear } from './answers.ts';
import { gridCells } from './cells.ts';
import { seasonFactor } from './factors.ts';
import { NO_REASON, computeHour } from './kernel.ts';
import { orderSpecies } from './orderSpecies.ts';
import { placeAt, safetyAt, speciesFor, verdictAt } from './place.ts';
import { scorePlace } from './scorePlace.ts';
import { GroundReader, ScoreData, Sea } from './sea.ts';
import { NOW, type SeaOptions, XOVE, rng, world } from './testWorld.ts';

/** Thousands of real cases: slow when the machine is busy with other suites. */
vi.setConfig({ testTimeout: 120_000 });

const go = () => Promise.resolve(true);
const CALM: SeaOptions = { waves: 0.3, wind: 0.45 };
const T0 = floorHour(NOW);
const query = (species: SpeciesChoice, mode: FishingMode = 'shore', now = NOW): ScoreQuery => ({ species, mode, methods: [], now }); // prettier-ignore

/** Points of water taken at random from the ground tiles off A Mariña, near enough to fish from the shore. */
function waterPoints(data: ScoreData, count: number, seed: number, mode: FishingMode) {
  const reader = new GroundReader(data, 0);
  const random = rng(seed);
  const out: { point: LatLon; ground: GroundInput }[] = [];
  while (out.length < count) {
    const point = { lat: 43.55 + random() * 0.25, lon: -7.95 + random() * 0.9 };
    const i = reader.seek(point.lat, point.lon);
    if (i < 0 || reader.isLand(i)) continue;
    const ground = reader.read(i);
    if (mode === 'shore' && ground.shoreDistanceM > 300) continue;
    out.push({ point, ground });
  }
  return out;
}
const candidatesOf = (data: ScoreData, mode: FishingMode, count: number): RankCandidate[] =>
  waterPoints(data, count, 77, mode).map(({ point, ground }, i) => ({
    spot: {
      id: `spot-${i}`, mode, ...point, label: { kind: 'place', placeId: `p${i}`, name: `Praia ${i}` }, near: null,
      tidePortId: 6, access: ['unverified'],
    },
    ground,
    distanceKm: distanceKm(XOVE, point),
  })); // prettier-ignore

let calm: ScoreData;
beforeAll(async () => {
  calm = await world(CALM);
}, 60_000);

describe('land and closed zones', () => {
  const around: readonly (readonly [number, number])[] = [[87, -17], [87, -16], [86, -17], [86, -16], [84, -18], [84, -19], [85, -18], [85, -19]]; // prettier-ignore
  it('get zero in points, frames and rankings, for every closed zone', async () => {
    const data = await world(CALM, around);
    const sea = new Sea(data, NOW);
    const random = rng(3);
    let tried = 0;
    for (const zone of zones().features) {
      const { effect, closedModes, onlySpecies } = zone.properties;
      const species = onlySpecies?.[0] ?? 'lubina';
      for (const rings of zone.geometry.coordinates) {
        const [lons, lats] = [rings[0]!.map((p) => p[0]), rings[0]!.map((p) => p[1])];
        const box = { west: Math.min(...lons), east: Math.max(...lons), south: Math.min(...lats), north: Math.max(...lats) }; // prettier-ignore
        for (let n = 0; n < 40; n++) {
          const point = { lat: box.south + random() * (box.north - box.south), lon: box.west + random() * (box.east - box.west) }; // prettier-ignore
          if (!insidePolygon(point, rings)) continue;
          for (const mode of ['shore', 'boat'] as const) {
            if (effect !== 'closed' && !closedModes.includes(mode)) continue;
            // Even if the tile says the zone is open and everything else is perfect.
            const ground = { ...perfectGround, zone: 'none' as const };
            const place = placeAt(sea, point, ground, mode);
            const v = verdictAt(sea, place, T0, species, safetyAt(sea, place, T0));
            expect(v.result).toMatchObject({ kind: 'vetoed', score: 0, veto: 'closedZone' });
            expect(v.recommendation.allowed).toBe(false);
            tried++;
          }
        }
        const grid = scoreGridFor({ west: box.west - 0.01, east: box.east + 0.01, south: box.south - 0.01, north: box.north + 0.01 }, 11, 'full'); // prettier-ignore
        for (const mode of ['shore', 'boat'] as const) {
          if (effect !== 'closed' && !closedModes.includes(mode)) continue;
          const cells = gridCells(sea, mode, grid, 0);
          const out = arrays(cells.count);
          computeHour(cells, T0, onlySpecies ?? SPECIES_IDS, out);
          for (let i = 0; i < cells.count; i++) {
            const inside = insidePolygon({ lat: cells.lat[i]!, lon: cells.lon[i]! }, rings);
            if (!inside && cells.firstVeto[i] !== 1) continue;
            expect(out.score[i]).toBe(255);
            expect(unpackFlags(out.flags[i]!).notRecommended).toBe(true);
          }
        }
      }
    }
    expect(tried).toBeGreaterThan(100);
  });
  it('octopus alone is closed inside the rías: Decreto 15/2011, annex III', async () => {
    const sea = new Sea(await world(CALM, around), NOW);
    const at = (lat: number, lon: number, species: 'pulpo' | 'lubina') => {
      const place = placeAt(sea, { lat, lon }, { ...perfectGround, zone: 'none' }, 'shore');
      const { result } = verdictAt(sea, place, T0, species, safetyAt(sea, place, T0));
      return result.kind === 'vetoed' ? result.veto : null;
    };
    const inside = [[43.69, -7.6], [43.36, -8.39], [42.6, -8.85], [42.43, -8.705], [42.345, -8.6], [42.79, -8.95]] as const; // prettier-ignore
    for (const [lat, lon] of inside) {
      expect(at(lat, lon, 'pulpo'), `${lat} ${lon}`).toBe('closedZone');
      expect(at(lat, lon, 'lubina'), `${lat} ${lon}`).not.toBe('closedZone');
    }
    expect(at(43.74, -7.48, 'pulpo')).not.toBe('closedZone');
  });
  it('a tap on land moves to the nearest water and says how far', async () => {
    const a = await answerPoint(new Sea(calm, NOW), query('any'), { lat: 43.7, lon: -7.48 }, [T0], go);
    expect(a!.movedKm).toBeGreaterThan(0.1);
    expect(a!.movedKm).toBeLessThan(5);
    expect(a!.ground.state).not.toBe('land');
    expect(
      await answerPoint(new Sea(calm, NOW), query('any'), { lat: 43.4, lon: -7.6 }, [T0], go),
    ).toBeNull();
  });
  it('from the shore, a tap on a coloured cell at the opening zoom finds water one can fish', () => {
    const sea = new Sea(calm, NOW);
    const view = { west: -7.75, south: 43.6, east: -7.2, north: 43.78 };
    const cells = gridCells(sea, 'shore', scoreGridFor(view, 9.5, 'full'), 1);
    const out = arrays(cells.count);
    computeHour(cells, T0, speciesFor(query('lubina'), T0), out);
    let tapped = 0;
    let refused = 0;
    for (let i = 0; i < cells.count; i++) {
      if (out.score[i] === 255 || unpackFlags(out.flags[i]!).notRecommended) continue;
      tapped++;
      const found = groundNear(sea, { lat: cells.lat[i]!, lon: cells.lon[i]! }, 'shore');
      expect(found).not.toBeNull();
      const { result } = verdictAt(
        sea,
        placeAt(sea, found!.point, found!.ground, 'shore'),
        T0,
        'lubina',
        safetyAt(sea, placeAt(sea, found!.point, found!.ground, 'shore'), T0),
      );
      if (result.kind === 'vetoed' || result.outOfReach) refused++;
    }
    expect(tapped).toBeGreaterThan(50);
    expect(refused / tapped).toBeLessThan(0.05);
  });
  it('a tap on exposed rock keeps the strict limits when it moves to calmer water', async () => {
    const data = await world({ waves: 0.75 });
    const sea = new Sea(data, NOW);
    for (const [lat, lon] of [[43.71196, -7.60339], [43.4483, -8.30553]] as const) {
      const p = { lat, lon };
      const own = groundNear(sea, p)!;
      const found = groundNear(sea, p, 'shore')!;
      expect(found.movedKm).toBeGreaterThan(0);
      expect(found.ground.exposure).toBeGreaterThanOrEqual(own.ground.exposure);
      expect(own.ground.exposure).toBeGreaterThan(safetyConfig().exposedAbove);
      // Never softer than the rock itself, hour by hour.
      const [rock, moved] = [own, found].map((g) => placeAt(sea, g.point, g.ground, 'shore'));
      for (let h = 0; h < 72; h++) {
        const t = addHours(T0, h);
        if (safetyAt(sea, rock!, t).level === 'danger') expect(safetyAt(sea, moved!, t).level).toBe('danger');
      }
    }
  }); // prettier-ignore
  it('a tap on the shore of a closed zone does not move out of it', () => {
    const found = groundNear(new Sea(calm, NOW), { lat: 43.67978, lon: -8.0701 }, 'shore')!;
    expect(found.ground.zone).not.toBe('none');
  });
  it('in a harbour the open-sea wave stays out of the index, lowers the confidence and still decides safety', () => {
    const sea = new Sea(calm, NOW);
    const of = (exposure: number, mode: FishingMode = 'shore') => {
      const place = placeAt(sea, XOVE, { ...perfectGround, exposure }, mode);
      const { result } = verdictAt(sea, place, T0, 'lubina', safetyAt(sea, place, T0));
      if (result.kind !== 'scored') throw new Error(result.kind);
      return { ...result, swell: result.factors.find((f) => f.id === 'swell')! };
    };
    const quay = of(0.05);
    expect(quay.swell).toMatchObject({ suitability: null, value: { key: 'factor.swell.value.inside' } });
    expect(quay.unknownLimits).toEqual([]);
    expect(of(0.5).swell.suitability).not.toBeNull();
    expect(of(0.05, 'boat').swell.suitability).not.toBeNull();
    expect(quay.confidence.value).toBeLessThan(of(0.2).confidence.value);
  });
});

const perfectGround: GroundInput = {
  state: 'sea', zone: 'none', depth: depthBelowLat(8), slopeDeg: 3, reliefNearM: 3, reliefWideM: 3, headland: 1,
  seabed: 'rock', shoreDistanceM: 100, toShore: null, exposure: 0.5, smoothedSeafloor: false, depthSource: 'emodnet',
  maskFromDepth: false,
}; // prettier-ignore
const arrays = (n: number) => ({
  score: new Uint8Array(n), confidence: new Uint8Array(n), flags: new Uint8Array(n), species: new Uint8Array(n),
  reason: new Uint8Array(n),
}); // prettier-ignore

describe('hiding any input never turns "not allowed" into "allowed"', () => {
  type Hide = readonly [string, (data: ScoreData) => void];
  const variables: readonly ForecastVariable[] = [
    'seaTemperature', 'currentSpeed', 'waveHeight', 'wavePeriod', 'windSpeed', 'windFrom', 'windGust', 'pressure',
    'cloudCover', 'precipitation', 'weatherCode', 'visibility', 'cape',
  ]; // prettier-ignore
  const missing = -32768;
  /** Hides one variable at every node, or only at some. */
  const hideVariable = (v: ForecastVariable, some: boolean): Hide => [
    `${v}${some ? ' at some nodes' : ''}`,
    (d) => {
      for (const [id, tile] of d.forecast) {
        if (tile === 'absent') continue;
        const { hours } = tile.header;
        const column = tile.data[v].map((x, i) => (!some || Math.floor(i / hours) % 3 === 0 ? missing : x));
        d.forecast.set(id, { ...tile, data: { ...tile.data, [v]: column } });
      }
    },
  ];
  const others: readonly Hide[] = [
    ['tides', (d) => d.tides.clear()],
    ['one tide port', (d) => d.tides.delete('port 6')],
    ['satellite', (d) => d.satellite.clear()],
    ['one forecast tile', (d) => d.forecast.delete('f_87_-15')],
    ['the ocean group', (d) => {
      for (const [id, tile] of d.forecast) {
        if (tile === 'absent') continue;
        const empty = tile.data.seaTemperature.map(() => missing);
        const { groups } = tile.header;
        const header = { ...tile.header, groups: { ...groups, ocean: { ...groups.ocean, fetchedAt: null } } };
        d.forecast.set(id, { header, data: { ...tile.data, seaTemperature: empty, currentSpeed: empty } });
      }
    }],
    ['seabed', (d) => {
      for (const [id, s] of d.seafloor) if (s !== 'absent') d.seafloor.set(id, { ...s, seabed: s.seabed.map(() => 0) });
    }],
    ['depth', (d) => {
      for (const [id, s] of d.seafloor) if (s !== 'absent') d.seafloor.set(id, { ...s, depth: s.depth.map(() => 65535) });
    }],
    ['ground tiles', (d) => d.seafloor.clear()],
  ]; // prettier-ignore
  const all: readonly Hide[] = [
    ...variables.flatMap((v) => [hideVariable(v, false), hideVariable(v, true)]),
    ...others,
  ];

  /** Waves near the limits, so that many hours are blocked and many are not. */
  const base = () => world({ waves: 0.55, wind: 0.8 });
  const copy = (d: ScoreData): ScoreData => {
    const c = new ScoreData();
    for (const k of ['forecast', 'seafloor', 'coast', 'satellite', 'tides'] as const)
      for (const [id, v] of d[k]) (c[k] as Map<string, unknown>).set(id, v);
    c.warnings = d.warnings;
    return c;
  };
  const cases: readonly [SpeciesChoice, FishingMode][] = [
    ['any', 'shore'],
    ['maragota', 'shore'],
    ['any', 'boat'],
    ['abadejo', 'boat'],
  ];

  it('in frames', async () => {
    const known = await base();
    const grid = scoreGridFor({ west: -7.65, south: 43.6, east: -7.2, north: 43.8 }, 11, 'draft');
    const hours = [3, 22, 24, 27, 60, 100, 123, 143].map((h) => addHours(T0, h));
    let blocked = 0;
    let open = 0;
    const flagsOf = (d: ScoreData, s: SpeciesChoice, m: FishingMode) => {
      const cells = gridCells(new Sea(d, NOW), m, grid, 0);
      return hours.map((t) => {
        const out = arrays(cells.count);
        computeHour(cells, t, speciesFor(query(s, m), t), out);
        return out.reason;
      });
    };
    for (const [s, m] of cases) {
      const before = flagsOf(known, s, m);
      for (const [name, hide] of all) {
        const d = copy(known);
        hide(d);
        flagsOf(d, s, m).forEach((after, h) => {
          let raised = 0;
          after.forEach((r, i) => {
            if (before[h]![i] === NO_REASON) return void open++;
            blocked++;
            if (r === NO_REASON) raised++;
          });
          expect(raised, `${s} ${m} without ${name}, hour ${h}`).toBe(0);
        });
      }
    }
    expect(Math.min(blocked, open)).toBeGreaterThan(20_000);
  }, 120_000);

  it('in points and their windows', async () => {
    const known = await base();
    const week = Array.from({ length: 168 }, (_, i) => addHours(T0, i));
    const allowedAt = async (d: ScoreData, s: SpeciesChoice, m: FishingMode, p: LatLon) => {
      const a = await answerPoint(new Sea(d, NOW), query(s, m), p, week, go);
      const allowed = new Set(a!.hours.filter((h) => h.verdicts[0]?.recommendation.allowed).map((h) => h.t));
      const inWindows = new Set<UtcMs>();
      if (a!.windows.kind === 'windows')
        for (const w of a!.windows.windows)
          for (let t: number = w.start; t < w.end; t += HOUR) inWindows.add(t as UtcMs);
      return { allowed, inWindows };
    };
    let windows = 0;
    for (const [k, [s, m]] of cases.entries()) {
      for (const { point } of waterPoints(known, 2, 40 + k, m)) {
        const before = await allowedAt(known, s, m, point);
        for (const [name, hide] of all) {
          if (name === 'ground tiles') continue; // the point itself would move
          const d = copy(known);
          hide(d);
          const after = await allowedAt(d, s, m, point);
          for (const t of after.allowed) expect(before.allowed.has(t), `${s} ${m} ${name}`).toBe(true);
          for (const t of after.inWindows) expect(before.allowed.has(t), `${s} ${m} ${name}`).toBe(true);
          windows += after.inWindows.size;
        }
      }
    }
    expect(windows).toBeGreaterThan(100);
  }, 120_000);

  it('in the ranking', async () => {
    const known = await base();
    let listed = 0;
    for (const [s, m] of cases) {
      const candidates = candidatesOf(known, m, 25);
      const sea = new Sea(known, NOW);
      for (const [name, hide] of all) {
        const d = copy(known);
        hide(d);
        const { ranked } = await answerRank(new Sea(d, NOW), query(s, m), candidates, 'week', XOVE, go);
        for (const r of ranked) {
          listed++;
          expect(r.recommendation.allowed).toBe(true);
          const c = candidates.find((x) => x.spot.id === r.spot.id)!;
          const place = placeAt(sea, r.spot, c.ground, m);
          const safety = safetyAt(sea, place, r.t);
          const best = orderSpecies(speciesFor(query(s, m), r.t).map((id) => verdictAt(sea, place, r.t, id, safety)))[0]!; // prettier-ignore
          expect(best.recommendation.allowed, `${s} ${m} ${name} ${r.spot.id}`).toBe(true);
        }
      }
    }
    expect(listed).toBeGreaterThan(200);
  }, 120_000);
});

describe('one unsuitable factor cannot be hidden', () => {
  const at = (species: SpeciesId, ground: Partial<GroundInput>, change: Partial<HourInput>) => {
    const r = scorePlace(
      {
        ground: { ...perfectGround, ...ground },
        nodes: [{ weight: 1, hour: { ...ideal(species), ...change } }],
        quality: { oceanDistanceKm: 5, cellAcrossLand: false, horizonHours: 0, ageFraction: 0, tideSource: 'port', inGalicia: true }, // prettier-ignore
      },
      species,
      'boat',
    );
    if (r.kind !== 'scored') throw new Error(r.veto);
    return r;
  };
  /** The best moment of the tide for the species, with the water moving. */
  const bestTide = (p: ReturnType<typeof speciesProfile>) => {
    const values = [p.tide.value.low, p.tide.value.flood, p.tide.value.high, p.tide.value.ebb];
    const cycle = values.indexOf(Math.max(...values)) / 4;
    const phase = (['slackLow', 'rising', 'slackHigh', 'falling'] as const)[cycle * 4]!;
    return { level: { datum: 'lat', height: 0 }, rate: 1, cycle, phase } as unknown as HourInput['tide'];
  };
  const ideal = (species: SpeciesId) => {
    const p = speciesProfile(species);
    const { dawn, day, dusk, night } = p.light.value;
    const best = Math.max(dawn, day, dusk, night);
    return {
      t: parseInstant('2026-10-15T12:00Z'),
      seaTemperatureC: (p.temperatureC.preferred.value[0] + p.temperatureC.preferred.value[1]) / 2,
      seaTemperatureTrendC: 0, currentMs: (p.currentMs.value[0] + p.currentMs.value[1]) / 2,
      waveHeightM: (p.swellHsM.value.idealLow + p.swellHsM.value.idealHigh) / 2, wavePeriodS: 8, waveFrom: null,
      windMs: 1, windFrom: directionFrom(90), cloudCover: 0, pressureTrendHpa: 0, tide: bestTide(p), coefficient: null,
      sunAltitudeDeg: best === night ? -30 : best === day ? 40 : 0, sunRising: best === dawn, moonPhase: 0,
      chlorophyll: 3, temperatureFront: 0.2,
    };
  }; // prettier-ignore

  it('lethal water, a storm, or the wrong ground or depth leave almost nothing', () => {
    for (const p of speciesConfig().species) {
      const good = at(p.id, { depth: depthBelowLat(12) }, {});
      expect(good.score, p.id).toBeGreaterThan(75);
      expect(at(p.id, {}, { seaTemperatureC: 33 }).score, p.id).toBeLessThan(7);
      expect(at(p.id, {}, { waveHeightM: 6 }).score, p.id).toBeLessThan(7);
      const { total, anglerUseful } = p.depthM;
      const deep = Math.min(total.value[1], 3 * anglerUseful.value[1]);
      expect(at(p.id, { depth: depthBelowLat(deep) }, {}).score, p.id).toBeLessThan(35);
    }
    expect(at('maragota', { seabed: 'mud' }, {}).score).toBeLessThan(7);
    expect(at('maragota', {}, { sunAltitudeDeg: -30 }).score).toBeLessThan(35);
  });
  it('hiding any secondary input never raises the index', () => {
    const random = rng(11);
    const pick = (a: number, b: number) => a + (b - a) * random();
    const gaps = [
      { tide: null }, { currentMs: null }, { seaTemperatureTrendC: null }, { pressureTrendHpa: null },
      { chlorophyll: null }, { temperatureFront: null }, { chlorophyll: null, temperatureFront: null },
      { wavePeriodS: null }, { windMs: null, windFrom: null },
    ]; // prettier-ignore
    const flat = { slopeDeg: null, reliefNearM: null, reliefWideM: null };
    for (let n = 0; n < 400; n++) {
      const species = SPECIES_IDS[n % SPECIES_IDS.length]!;
      const tide = {
        level: { datum: 'lat', height: 0 },
        rate: pick(-1, 1),
        cycle: random(),
        phase: 'rising',
      };
      const hour = {
        tide: tide as unknown as HourInput['tide'], currentMs: pick(0, 1.5), seaTemperatureTrendC: pick(-2, 1),
        pressureTrendHpa: pick(-15, 15), chlorophyll: pick(0.1, 5), temperatureFront: pick(0, 0.3), wavePeriodS: pick(3, 16),
        waveHeightM: pick(0, 3), windMs: pick(0, 15), windFrom: directionFrom(pick(0, 360)), sunAltitudeDeg: pick(-40, 40),
      }; // prettier-ignore
      const ground = { slopeDeg: pick(0, 8), reliefNearM: pick(-6, 12), depth: depthBelowLat(pick(3, 40)) };
      const full = at(species, ground, hour).score;
      for (const gap of gaps) {
        expect(at(species, ground, { ...hour, ...gap }).score, `${species} ${Object.keys(gap).join()}`).toBeLessThanOrEqual(full); // prettier-ignore
      }
      expect(at(species, { ...ground, ...flat }, hour).score, `${species} relief`).toBeLessThanOrEqual(full);
    }
  });
  it('names it as limiting, and every contribution adds up', () => {
    const r = at('maragota', { seabed: 'mud' }, { waveHeightM: 6 });
    expect(r.factors.filter((f) => f.limiting).map((f) => f.id)).toEqual(['seabed', 'swell']);
    expect(r.factors.map((f) => f.id)).toEqual([...FACTOR_IDS]);
  });
  it('sea bass from the shore: 1.2 m beats both a flat sea and 3 m', () => {
    const wave = (h: number) => at('lubina', {}, { waveHeightM: h }).score;
    expect(wave(1.2)).toBeGreaterThan(wave(0.2) + 20);
    expect(wave(1.2)).toBeGreaterThan(wave(3) + 50);
  });
});

describe('over the real week', () => {
  const sample = (data: ScoreData, mode: FishingMode, n = 12) => {
    const sea = new Sea(data, NOW);
    const week = Array.from({ length: 56 }, (_, i) => addHours(T0, i * 3));
    return waterPoints(data, n, 9, mode).flatMap(({ point, ground }) => {
      const place = placeAt(sea, point, ground, mode);
      return week.flatMap((t) => {
        const safety = safetyAt(sea, place, t);
        return SPECIES_IDS.map((id) => verdictAt(sea, place, t, id, safety));
      });
    });
  };
  it('contributions add up, weights add up, and what is over the limits is never allowed', () => {
    for (const mode of ['shore', 'boat'] as const) {
      let scored = 0;
      for (const { result, recommendation } of sample(calm, mode)) {
        if (recommendation.safety.level === 'danger') expect(recommendation.allowed).toBe(false);
        if (result.kind === 'vetoed') continue;
        scored++;
        expect(result.factors.reduce((s, f) => s + f.pointsLost, 0)).toBe(100 - result.score);
        expect(result.factors.reduce((s, f) => s + f.weight, 0)).toBeCloseTo(1);
        const { confidence, explanation } = result;
        if (confidence.band === 'low') expect(confidence.causes.length).toBeGreaterThan(0);
        expect(Math.max(explanation.pros.length, explanation.cons.length)).toBeLessThanOrEqual(2);
      }
      expect(scored).toBeGreaterThan(3000);
    }
  });
  it('a huge swell is never recommended anywhere, however good the index', async () => {
    const storm = await world({ waves: 2.5 });
    for (const mode of ['shore', 'boat'] as const) {
      for (const v of sample(storm, mode)) expect(v.recommendation.allowed).toBe(false);
      const candidates = candidatesOf(storm, mode, 15);
      const r = await answerRank(new Sea(storm, NOW), query('any', mode), candidates, 'week', XOVE, go);
      expect(r.ranked).toEqual([]);
      // In harbours nobody knows the wave, which blocks as danger does.
      const { danger = 0, safetyUnknown = 0 } = r.excluded;
      expect(danger + safetyUnknown).toBe(15);
      expect(danger).toBeGreaterThan(0);
      if (mode === 'boat') expect(safetyUnknown).toBe(0);
      expect(r.answer!.kind).toBe('noSafeWindow');
    }
  });
  it('moving only the moon changes the index by at most 5 points', () => {
    const sea = new Sea(calm, NOW);
    let largest = 0;
    for (const { point, ground } of waterPoints(calm, 30, 21, 'boat')) {
      for (const h of [0, 9, 14, 40]) {
        const nodes = sea
          .nodesAt(point)
          .map(({ node, weight }) => ({ weight, hour: node.hour(addHours(T0, h)) }));
        for (const id of SPECIES_IDS) {
          const scores = [0, 0.1, 0.25, 0.4, 0.5, 0.75].map(
            (moonPhase) =>
              scorePlace(
                {
                  ground,
                  nodes: nodes.map((n) => ({ ...n, hour: { ...n.hour, moonPhase } })),
                  quality: { oceanDistanceKm: 5, cellAcrossLand: false, horizonHours: 0, ageFraction: 0, tideSource: 'port', inGalicia: true }, // prettier-ignore
                },
                id,
                'boat',
              ).score,
          );
          largest = Math.max(largest, Math.max(...scores) - Math.min(...scores));
        }
      }
    }
    expect(largest).toBeGreaterThan(0);
    expect(largest).toBeLessThanOrEqual(5);
  });
  it('safety is that of the worst node in use, not of the nearest', async () => {
    const data = await world(CALM);
    const sea = new Sea(data, NOW);
    const nodes = sea.nodesAt(XOVE);
    const far = [...nodes].sort((a, b) => a.weight - b.weight)[0]!;
    expect(far.weight).toBeLessThan(0.3);
    const rough = await world({ ...CALM, edit: (v, value, node) => (v === 'waveHeight' && node === far.node.index ? 4 : value) }); // prettier-ignore
    const level = (d: ScoreData) => {
      const s = new Sea(d, NOW);
      const place = placeAt(s, XOVE, perfectGround, 'shore');
      return safetyAt(s, place, addHours(T0, 5)).level;
    };
    expect(level(data)).not.toBe('danger');
    expect(level(rough)).toBe('danger');
  });
});

describe('old data stops recommending', () => {
  it('as soon as one group passes its hard age, everywhere', async () => {
    const allowed = async (ageHours: number) => {
      const data = await world({ ...CALM, fetchedAt: addHours(NOW, -ageHours) });
      const sea = new Sea(data, NOW);
      const candidates = candidatesOf(data, 'shore', 20);
      const ranking = await answerRank(sea, query('any'), candidates, 'week', XOVE, go);
      const point = await answerPoint(sea, query('any'), candidates[0]!.spot, [T0, addHours(T0, 24)], go);
      const cells = gridCells(sea, 'shore', scoreGridFor({ west: -7.6, south: 43.6, east: -7.3, north: 43.8 }, 11, 'draft'), 0); // prettier-ignore
      const out = arrays(cells.count);
      let shown = 0;
      for (const h of [0, 24, 27]) {
        computeHour(cells, addHours(T0, h), SPECIES_IDS, out);
        shown += out.reason.filter((r) => r === NO_REASON).length;
      }
      return { listed: ranking.ranked.length, shown, point: point!, ranking };
    };
    const fresh = await allowed(1);
    expect(fresh.listed).toBeGreaterThan(5);
    expect(fresh.shown).toBeGreaterThan(50);
    const old = await allowed(37); // weather may be 36 h old
    expect(old).toMatchObject({ listed: 0, shown: 0 });
    expect(old.point.windows.kind).toBe('none');
    for (const h of old.point.hours) {
      expect(h.verdicts[0]!.recommendation.blocked).toContain('forecastExpired');
      expect(h.verdicts[0]!.recommendation.safety.level).not.toBe('ok');
    }
    // And a verdict given just before ends when the data does.
    const almost = await allowed(35.5);
    expect(almost.ranking.validUntil - NOW).toBeLessThanOrEqual(HOUR / 2);
  });
});

describe('"any species"', () => {
  it('never names a fish in a closed season, nor one far from its best months while others do well', async () => {
    const random = rng(4);
    for (const month of [1, 2, 6, 8, 12]) {
      const start = parseInstant(`2026-${String(month).padStart(2, '0')}-03T00:00Z`);
      const now = addHours(start, 82);
      const data = await world({ ...CALM, start, fetchedAt: now });
      const sea = new Sea(data, now);
      for (const { point, ground } of waterPoints(data, 25, month, 'boat')) {
        for (const mode of ['shore', 'boat'] as const) {
          const place = placeAt(sea, point, ground, mode);
          const t = addHours(floorHour(now), Math.floor(random() * 150));
          const safety = safetyAt(sea, place, t);
          const verdicts = orderSpecies(speciesFor(query('any', mode, now), t).map((id) => verdictAt(sea, place, t, id, safety))); // prettier-ignore
          const best = verdicts[0]!;
          expect(best.recommendation.season.state).toBe('open');
          if (month <= 2) expect(best.result.species).not.toBe('abadejo');
          if (month === 6) expect(best.result.species).not.toBe('pulpo');
          if (best.result.kind === 'scored' && best.result.score >= 50) {
            expect(seasonFactor(speciesProfile(best.result.species), t), `${best.result.species} in ${month}`).toBeGreaterThanOrEqual(0.25); // prettier-ignore
          }
        }
      }
    }
  });
  it('is allowed exactly when some species is, and obeys the methods', () => {
    const only = speciesFor({ species: 'any', mode: 'shore', methods: ['squidJig'] }, NOW);
    expect(only).toEqual(['calamar']);
    expect(speciesFor({ species: 'pulpo', mode: 'shore', methods: ['squidJig'] }, NOW)).toEqual(['pulpo']);
    expect(speciesFor({ species: 'any', mode: 'shore', methods: [] }, parseInstant('2027-01-10T12:00Z'))).not.toContain('abadejo'); // prettier-ignore
  });
});
