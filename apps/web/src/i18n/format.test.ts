import { utcMs } from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { compassKey } from './compass.ts';
import { formatFor, i18nFor } from './index.ts';

const es = formatFor('es', 'kmh');
const gl = formatFor('gl', 'kmh');
const en = formatFor('en', 'knots');
const at = (iso: string) => utcMs(Date.parse(iso));
/** The spaces that keep a figure with its unit read here as normal ones. */
const plain = (s: string) => s.replace(/[\u00a0\u202f]/g, ' ');
const MIN = 60_000;
const H = 60 * MIN;

describe('format', () => {
  it('writes the hour of Galicia, whatever the clock of the device', () => {
    expect(es.clock(at('2026-12-27T10:00Z'))).toBe('11:00');
    expect(es.clock(at('2026-07-27T10:00Z'))).toBe('12:00');
    expect(es.clock(at('2026-12-27T23:30Z'))).toBe('00:30');
  });
  it('names the day of Galicia near midnight', () => {
    expect(plain(es.day(at('2026-12-27T23:30Z')))).toBe('lunes 28');
    expect(plain(en.day(at('2026-12-27T22:30Z')))).toMatch(/Sunday 27|27 Sunday/);
  });
  it('writes windows, also over midnight and with the clock change', () => {
    expect(plain(es.window(at('2026-12-27T15:00Z'), at('2026-12-27T17:00Z')))).toBe('16–18 h');
    expect(plain(es.window(at('2026-12-27T21:00Z'), at('2026-12-27T23:00Z')))).toBe('22–24 h');
    // On 28 March 2027 the clock jumps from 2 to 3.
    expect(plain(es.window(at('2027-03-28T00:00Z'), at('2027-03-28T02:00Z')))).toBe('1–4 h');
  });
  it('uses the decimal comma and one unit per reading', () => {
    expect(plain(es.height(1.44))).toBe('1,4 m');
    expect(plain(gl.height(1.44))).toBe('1,4 m');
    expect(plain(en.height(1.44))).toBe('1.4 m');
    expect(plain(es.speed(10))).toBe('36 km/h');
    expect(plain(en.speed(10))).toMatch(/^19 /);
  });
  it('says long times in one unit', () => {
    expect(plain(es.duration(2 * H + 29 * MIN))).toBe('2 h 29 min');
    expect(plain(es.duration(74 * H))).toBe('3 días');
    expect(plain(gl.age(74 * H))).toBe('3 días');
    expect(plain(en.age(74 * H))).toBe('3 days');
    expect(plain(es.age(20_000))).toBe('1 min');
    expect(plain(es.age(40 * MIN))).toBe('40 min');
  });
});

describe('compassKey', () => {
  it('goes round, also past the ends', () => {
    expect(compassKey(0)).toBe('compass.short.n');
    expect(compassKey(359)).toBe('compass.short.n');
    expect(compassKey(-45)).toBe('compass.short.nw');
    expect(compassKey(337.5)).toBe('compass.short.nnw');
    expect(compassKey(130, 'long')).toBe('compass.long.se');
  });
  it('has a text for every bearing in the three languages', () => {
    for (const locale of ['es', 'gl', 'en'] as const)
      for (let d = 0; d < 360; d += 5)
        for (const form of ['short', 'long'] as const)
          expect(i18nFor(locale).t(compassKey(d, form))).not.toContain('compass.');
  });
});

describe('translator', () => {
  it('chooses the plural and writes the count', () => {
    const { plural } = i18nFor('es');
    expect(plural('settings.layers.on', 1)).toContain('1');
    expect(plural('settings.layers.on', 1)).not.toBe(plural('settings.layers.on', 2));
  });
  it('joins lists as each language does', () => {
    expect(i18nFor('es').list(['a', 'b', 'c'])).toBe('a, b y c');
    expect(i18nFor('gl').list(['a', 'b', 'c'])).toBe('a, b e c');
  });
});
