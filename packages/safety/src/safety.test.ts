import { readFileSync } from 'node:fs';
import {
  type OfficialWarning,
  type SafetyInput,
  type WarningsReport,
  HOUR,
  SAFETY_LEVELS,
  addHours,
  parseInstant,
  parseOpenMeteoGmt,
} from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { scoringConfig } from '@marea/config';
import { assessSafety, neededConfidence, warningsAt, worstOfNodes } from './index.ts';

type Hour = SafetyInput['hours'][number];
const t0 = parseInstant('2026-12-27T10:00Z');
const calm: Hour = {
  t: t0, waveHeightM: 0.5, wavePeriodS: 7, windMs: 3, gustMs: 5, visibilityM: 20_000, weatherCode: 1, capeJkg: 0,
  precipitationMm: 0,
}; // prettier-ignore
const around = (h: Partial<Hour>): Hour[] => [-1, 0, 1].map((d) => ({ ...calm, ...h, t: addHours(t0, d) }));
const input = (hours: readonly Hour[], more: Partial<SafetyInput> = {}): SafetyInput => ({
  t: t0, mode: 'shore', exposure: 0.2, cell: { lat: 43.875, lon: -7.458 }, hours, warnings: [],
  warningsChecked: true, forecastExpired: false, leadHours: 0, ...more,
}); // prettier-ignore
const level = (h: Partial<Hour>, more: Partial<SafetyInput> = {}) =>
  assessSafety(input(around(h), more)).level;

describe('assessSafety', () => {
  it('does not judge a harbour by the open sea, and never recommends what it does not know', () => {
    const rough = assessSafety(input(around({ waveHeightM: 3.4 }), { exposure: 0.05 }));
    expect(rough.level).toBe('unknown');
    expect(rough.reasons.map((r) => r.cause)).toEqual(['shelteredWaves']);
    expect(level({ waveHeightM: 3.4 }, { exposure: 0.11 })).toBe('danger');
    expect(level({ waveHeightM: 3.4, gustMs: 25 }, { exposure: 0.05 })).toBe('danger');
    expect(level({ waveHeightM: 3.4 }, { exposure: 0.05, mode: 'boat' })).toBe('danger');
  });
  it('asks for care on exposed shore at night, and only there', () => {
    expect(level({}, { exposure: 0.8, dark: true })).toBe('caution');
    expect(level({}, { exposure: null, dark: true })).toBe('caution');
    expect(level({}, { exposure: 0.2, dark: true })).toBe('ok');
    expect(level({}, { exposure: 0.8, mode: 'boat', dark: true })).toBe('ok');
    expect(level({ waveHeightM: 3 }, { exposure: 0.8, dark: true })).toBe('danger');
  });
  it('uses stricter limits on exposed rock, unknown exposure and boats', () => {
    const at = (waveHeightM: number, more: Partial<SafetyInput>) =>
      level({ waveHeightM, wavePeriodS: 5 }, more);
    expect([at(2.4, {}), at(2.5, {})]).toEqual(['caution', 'danger']);
    expect([at(1.9, { exposure: 0.4 }), at(2, { exposure: 0.4 })]).toEqual(['caution', 'danger']);
    expect(at(2, { exposure: null })).toBe('danger');
    expect([at(1.4, { mode: 'boat' }), at(1.5, { mode: 'boat' })]).toEqual(['caution', 'danger']);
  });

  it('does not trust a wave just under the limit days ahead', () => {
    const at = (waveHeightM: number, leadHours: number) =>
      level({ waveHeightM, wavePeriodS: 5 }, { exposure: 0.8, leadHours });
    expect([at(1.97, 10), at(1.97, 48), at(1.97, 142)]).toEqual(['caution', 'unknown', 'unknown']);
    expect([at(1.7, 100), at(1.7, 120)]).toEqual(['caution', 'unknown']);
    expect([at(1.5, 160), at(2.1, 160)]).toEqual(['caution', 'danger']);
    const swell = assessSafety(input(around({ waveHeightM: 1.6, wavePeriodS: 15 }), { exposure: 0.8, leadHours: 60 })); // prettier-ignore
    expect(swell.reasons[0]?.cause).toBe('wavesTooFarAhead');
  });
  it('catches long swell of moderate height and says which number decided', () => {
    const r = assessSafety(input(around({ waveHeightM: 2.4, wavePeriodS: 12 })));
    expect(r.level).toBe('danger');
    expect(r.reasons[0]).toMatchObject({
      cause: 'wavePower',
      decidedBy: { limit: 28, cell: { lat: 43.875 } },
    });
    expect(r.reasons[0]!.decidedBy!.value).toBeCloseTo(33.9, 1);
  });

  it('never calls a missing value safe', () => {
    for (const k of [
      'waveHeightM',
      'wavePeriodS',
      'windMs',
      'gustMs',
      'visibilityM',
      'weatherCode',
    ] as const) {
      expect(level({ [k]: null }), k).toBe('unknown');
    }
    expect(level({ capeJkg: null })).toBe('caution');
    expect(assessSafety(input(around({}).slice(0, 2))).reasons[0]!.cause).toBe('missingNeighbour');
    expect(level({}, { forecastExpired: true })).toBe('unknown');
    expect(level({})).toBe('ok');
  });

  it('PROPERTY: hiding any value never turns danger or unknown into ok or caution', () => {
    let seed = 11;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const blocked = (l: string) => l === 'danger' || l === 'unknown';
    let checked = 0;
    for (let n = 0; n < 4000; n++) {
      const hours = [-1, 0, 1].map((d) => ({
        t: addHours(t0, d), waveHeightM: random() * 3.2, wavePeriodS: 3 + random() * 11, windMs: random() * 14,
        gustMs: random() * 18, visibilityM: random() < 0.1 ? random() * 1500 : 20_000,
        weatherCode: random() < 0.05 ? 95 : 3, capeJkg: random() * 1000, precipitationMm: random() < 0.5 ? 0 : 1,
      })); // prettier-ignore
      const more = { mode: random() < 0.5 ? 'shore' : 'boat', exposure: random() } as const;
      if (!blocked(assessSafety(input(hours, more)).level)) continue;
      for (const k of Object.keys(calm) as (keyof Hour)[]) {
        for (let i = 0; i < 3; i++) {
          const hidden = hours.map((h, j) => (i === j && k !== 't' ? { ...h, [k]: null } : h));
          expect(blocked(assessSafety(input(hidden, more)).level), k).toBe(true);
          expect(
            blocked(
              assessSafety(
                input(
                  hours.filter((_, j) => j !== i),
                  more,
                ),
              ).level,
            ),
          ).toBe(true);
          checked++;
        }
      }
      expect(blocked(assessSafety(input(hours, { ...more, exposure: null })).level)).toBe(true);
    }
    expect(checked).toBeGreaterThan(10_000);
  });

  it('takes the worst node and keeps its cell', () => {
    const far = { lat: 43.79, lon: -7.46 };
    const near = assessSafety(input(around({ waveHeightM: 1.6, wavePeriodS: 5 })));
    const bad = assessSafety(input(around({ waveHeightM: 2.7, wavePeriodS: 5 }), { cell: far }));
    const joined = worstOfNodes([near, bad]);
    expect(joined.level).toBe('danger');
    expect(joined.reasons.filter((r) => r.cause === 'waveHeight')).toHaveLength(1);
    expect(joined.reasons[0]!.decidedBy).toMatchObject({ value: 2.7, cell: far });
  });
});

describe('official warnings', () => {
  const warning: OfficialWarning = {
    id: 'w', source: 'aemet', level: 'yellow', type: 'thunderstorm', onset: t0, expires: addHours(t0, 24),
    headline: 'Aviso', areaName: 'Costa', areaCodes: ['712701'],
    polygon: [[[-8, 43], [-7, 43], [-7, 44], [-8, 44], [-8, 43]]], url: 'https://www.aemet.es/',
  }; // prettier-ignore
  const place = { lat: 43.73, lon: -7.48 };
  it('apply until the hour after they expire, even when the service has been unreadable for hours', () => {
    const lost: WarningsReport = {
      status: 'unavailable', reason: 'upstream', officialUrl: 'https://www.aemet.es/',
      lastKnown: { fetchedAt: addHours(t0, -20), warnings: [warning] },
    }; // prettier-ignore
    const later = addHours(t0, 23);
    expect(warningsAt(lost, place, later)).toHaveLength(1);
    expect(warningsAt(lost, place, addHours(t0, 25))).toHaveLength(0);
    expect(warningsAt(lost, { lat: 42, lon: -8.8 }, later)).toHaveLength(0);
    expect(warningsAt({ ...lost, lastKnown: null }, place, later)).toHaveLength(0);
    const r = assessSafety(
      input(around({}), { warnings: warningsAt(lost, place, t0), warningsChecked: false }),
    );
    expect(r).toMatchObject({ level: 'danger', warningsChecked: false });
  });
  it('make the hours beside them dangerous too: a window cannot end where a red warning begins', () => {
    const start = addHours(t0, 6);
    const report: WarningsReport = {
      status: 'available', source: 'aemet', origin: 'live', fetchedAt: t0, warnings: [{ ...warning, onset: start, expires: addHours(start, 3) }],
    }; // prettier-ignore
    const at = (h: number) => warningsAt(report, place, addHours(start, h)).length;
    expect([-3, -2, -1, 0, 2, 3, 4].map(at)).toEqual([0, 0, 1, 1, 1, 1, 0]);
  });
});

describe('a sea that needs care', () => {
  it('needs a forecast of at least medium confidence', () => {
    const { bands, minimumToRecommend } = scoringConfig().confidence;
    expect(neededConfidence('ok')).toBe(minimumToRecommend);
    expect(neededConfidence('caution')).toBe(bands.medium);
  });
});

describe('the real week of 27 December 2026 off Xove', () => {
  const read = (name: string) =>
    JSON.parse(readFileSync(new URL(`../../../fixtures/open-meteo/${name}`, import.meta.url), 'utf8')) as {
      hourly: Record<string, (number | null)[]> & { time: string[] };
      hourly_units: Record<string, string>;
    };
  const sea = read('marine-hourly-all-vars-xove.json');
  const air = read('forecast-hourly-xove.json');
  const metres = air.hourly_units['wind_speed_10m'] === 'km/h' ? 1 / 3.6 : 1;
  const hours = sea.hourly.time.map((time, i): Hour => {
    const j = air.hourly.time.indexOf(time);
    const get = (k: string) => air.hourly[k]?.[j] ?? null;
    const speed = (k: string) => (get(k) === null ? null : get(k)! * metres);
    return {
      t: parseOpenMeteoGmt(time),
      waveHeightM: sea.hourly['wave_height']![i]!,
      wavePeriodS: sea.hourly['wave_period']![i]!,
      windMs: speed('wind_speed_10m'),
      gustMs: speed('wind_gusts_10m'),
      visibilityM: get('visibility'),
      weatherCode: get('weather_code'),
      capeJkg: get('cape'),
      precipitationMm: get('precipitation'),
    };
  });
  const usable = (more: Partial<SafetyInput>) =>
    Array.from({ length: 168 }, (_, i) => addHours(t0, i)).flatMap((t) => {
      const near = hours.filter((h) => Math.abs(h.t - t) <= HOUR);
      const l = assessSafety(input(near, { ...more, t })).level;
      return SAFETY_LEVELS.indexOf(l) < SAFETY_LEVELS.indexOf('unknown')
        ? [`${new Date(t).toISOString().slice(0, 13)} ${l}`]
        : [];
    });
  it('leaves one careful hour on sheltered shore, and none on exposed rock or by boat', () => {
    expect(usable({ exposure: 0.2 })).toEqual(['2027-01-03T09 caution']);
    expect(usable({ exposure: 0.8 })).toEqual([]);
    expect(usable({ mode: 'boat' })).toEqual([]);
  });
});
