import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  HOUR,
  civilDayBounds,
  civilToUtc,
  parseCivilDate,
  parseInstant,
  parseOpenMeteoGmt,
  toCivil,
  toCivilDate,
  zoneOffsetMinutes,
} from './time.ts';

const at = (date: string, hour: number, minute: number) => ({ ...parseCivilDate(date), hour, minute });
const iso = (t: number) => new Date(t).toISOString();

describe('time', () => {
  it('refuses text without a zone', () => {
    expect(() => parseInstant('2026-12-27T10:00')).toThrow(RangeError);
    expect(iso(parseOpenMeteoGmt('2026-12-27T10:00'))).toBe('2026-12-27T10:00:00.000Z');
  });
  it('knows winter and summer offsets', () => {
    expect(zoneOffsetMinutes(parseInstant('2026-12-27T00:00Z'))).toBe(60);
    expect(zoneOffsetMinutes(parseInstant('2026-06-27T00:00Z'))).toBe(120);
  });
  it('shows local dates across midnight and new year', () => {
    expect(toCivilDate(parseInstant('2026-12-31T23:30Z'))).toBe('2027-01-01');
    expect(toCivil(parseInstant('2026-06-01T22:15Z'))).toEqual({
      year: 2026,
      month: 6,
      day: 2,
      hour: 0,
      minute: 15,
    });
  });

  it('finds no instant in the skipped spring hour', () => {
    expect(civilToUtc(at('2026-03-29', 2, 30))).toEqual([]);
    expect(civilToUtc(at('2026-03-29', 1, 37)).map(iso)).toEqual(['2026-03-29T00:37:00.000Z']);
    expect(civilToUtc(at('2026-03-29', 3, 0)).map(iso)).toEqual(['2026-03-29T01:00:00.000Z']);
  });
  it('finds both instants in the repeated autumn hour', () => {
    expect(civilToUtc(at('2026-10-25', 2, 30)).map(iso)).toEqual([
      '2026-10-25T00:30:00.000Z',
      '2026-10-25T01:30:00.000Z',
    ]);
    expect(civilToUtc(at('2026-10-25', 3, 0)).map(iso)).toEqual(['2026-10-25T02:00:00.000Z']);
  });
  it('gives days of 23, 24 and 25 hours', () => {
    const hours = (d: '2026-03-29' | '2026-10-25' | '2026-12-27') => {
      const { start, end } = civilDayBounds(d);
      return (end - start) / HOUR;
    };
    expect([hours('2026-03-29'), hours('2026-12-27'), hours('2026-10-25')]).toEqual([23, 24, 25]);
  });
  it('rejects dates that do not exist', () => {
    expect(() => civilToUtc(at('2026-02-30', 0, 0))).toThrow(RangeError);
  });

  it.each(['autumn-2026-10-24_26', 'spring-2026-03-28_30'])(
    'turns the MeteoGalicia table of the %s change into evenly spaced tides',
    (name) => {
      const file = new URL(`../../../fixtures/meteogalicia/mareas-coruna-dst-${name}.json`, import.meta.url);
      const { mareas } = JSON.parse(readFileSync(file, 'utf8')) as {
        mareas: { data: string; listaMareas: { hora: string }[] }[];
      };
      const times = mareas.flatMap((day) =>
        day.listaMareas.map(({ hora }) => {
          const [h, m] = hora.split(':').map(Number);
          const found = civilToUtc(at(day.data.slice(0, 10), h!, m!));
          expect(found).toHaveLength(1);
          return found[0]!;
        }),
      );
      for (let i = 1; i < times.length; i++) {
        const gap = (times[i]! - times[i - 1]!) / HOUR;
        expect(gap).toBeGreaterThan(5.7);
        expect(gap).toBeLessThan(6.8);
      }
    },
  );
});
