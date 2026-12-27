import { type CivilDate, MINUTE, civilDayBounds, parseInstant } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { lightPhase, moonIllumination, moonPhaseAt, sunAt, sunDay, sunMoonDay } from './index.ts';

const coruna = { lat: 43.3667, lon: -8.3833 };
/**
 * Published by the US Naval Observatory for this point, in UTC, whole minutes. Read on 2026-12-27 from
 * https://aa.usno.navy.mil/api/rstt/oneday?date=2026-06-21&coords=43.3667,-8.3833&tz=0 (and 2026-12-27).
 */
const PUBLISHED = {
  '2026-06-21': {
    dawn: '2026-06-21T04:17Z', sunrise: '2026-06-21T04:53Z', sunset: '2026-06-21T20:18Z', dusk: '2026-06-21T20:53Z',
    moonrise: '2026-06-21T12:15Z', moonset: '2026-06-21T00:04Z', lit: 0.46,
  },
  '2026-12-27': {
    dawn: '2026-12-27T07:33Z', sunrise: '2026-12-27T08:05Z', sunset: '2026-12-27T17:04Z', dusk: '2026-12-27T17:37Z',
    moonrise: '2026-12-27T21:33Z', moonset: '2026-12-27T10:44Z', lit: 0.83,
  },
} as const; // prettier-ignore

describe('sun and moon at A Coruña against published times', () => {
  for (const [date, p] of Object.entries(PUBLISHED)) {
    it(date, () => {
      const day = sunMoonDay(coruna, date as CivilDate);
      expect(sunDay(coruna, date as CivilDate)).toEqual({ sunrise: day.sunrise, sunset: day.sunset });
      for (const k of ['dawn', 'sunrise', 'sunset', 'dusk', 'moonrise', 'moonset'] as const) {
        expect(Math.abs(day[k]! - parseInstant(p[k])) / MINUTE, k).toBeLessThanOrEqual(1);
      }
      expect(day.moonIllumination).toBeCloseTo(p.lit, 1);
      expect(sunAt(coruna, parseInstant(p.sunrise))).toMatchObject({ rising: true });
      expect(Math.abs(sunAt(coruna, parseInstant(p.sunrise)).altitudeDeg)).toBeLessThan(0.6);
      expect(sunAt(coruna, parseInstant(p.sunset)).rising).toBe(false);
    });
  }

  it('gives only moments of the asked day, also when the clock changes', () => {
    for (const date of ['2026-03-29', '2026-10-25', '2026-07-01'] as const) {
      const { start, end } = civilDayBounds(date);
      const { sunrise, sunset, moonrise, moonset } = sunMoonDay(coruna, date);
      for (const t of [sunrise, sunset, moonrise, moonset]) {
        if (t !== null) expect(t >= start && t < end).toBe(true);
      }
      expect(sunrise! < sunset!).toBe(true);
    }
  });

  it('has a day each month without a moonrise, and says so', () => {
    const days = Array.from(
      { length: 30 },
      (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}` as CivilDate,
    );
    expect(days.filter((d) => sunMoonDay(coruna, d).moonrise === null)).toHaveLength(1);
  });
});

describe('phases', () => {
  it('names the light by sun altitude and half of the day', () => {
    expect([
      lightPhase(-12.1, true), lightPhase(-11.9, true), lightPhase(7.9, false), lightPhase(8.1, false),
    ]).toEqual(['night', 'dawn', 'dusk', 'day']); // prettier-ignore
  });
  it('knows the new and the full moon', () => {
    // USNO: full moon 2026-12-24 01:28 UTC; new moon 2026-12-09 00:52 UTC.
    expect(moonPhaseAt(parseInstant('2026-12-24T01:28Z'))).toBeCloseTo(0.5, 1);
    expect(moonIllumination(moonPhaseAt(parseInstant('2026-12-24T01:28Z')))).toBeGreaterThan(0.99);
    expect(moonIllumination(moonPhaseAt(parseInstant('2026-12-09T00:52Z')))).toBeLessThan(0.01);
  });
});
