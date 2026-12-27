import {
  type ConfidenceCause,
  type HourVerdict,
  type SafetyLevel,
  type TideSeries,
  DEFAULT_POINT,
  HOUR,
  MINUTE,
  addHours,
  parseInstant,
  utcMs,
} from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { formatFor, i18nFor } from '../../i18n/index.ts';
import { type PointForecast } from '../../contracts.ts';
import {
  daysIn,
  markOf,
  nightsOf,
  scaleFor,
  snap,
  spanFrom,
  stepTime,
  summarise,
  timeAtX,
  wholeSpan,
  withinSpan,
  xOf,
} from './timeline.ts';
import { spoken, tideWords } from './words.ts';

const now = parseInstant('2026-12-27T10:20:00Z');
const span = spanFrom(now);

function verdict(t: number, score: number, level: SafetyLevel = 'ok', low = false): HourVerdict {
  const causes: { cause: ConfidenceCause; multiplier: number; message: never }[] = [];
  return {
    t: utcMs(t),
    result: {
      kind: 'scored',
      t: utcMs(t),
      species: 'lubina',
      score,
      confidence: { value: low ? 30 : 70, band: low ? 'low' : 'medium', causes },
    },
    recommendation: {
      allowed: level === 'ok' || level === 'caution',
      blocked: [],
      safety: { t, level, reasons: [] },
    },
  } as unknown as HourVerdict;
}
const forecast = (verdicts: readonly HourVerdict[]): PointForecast =>
  ({
    hours: verdicts.map((v) => ({ t: v.t, verdicts: [v] })),
    windows: { kind: 'none', blocked: [], outlook: {} },
    outlook: {},
  }) as unknown as PointForecast;

describe('the rule', () => {
  it('reaches exactly the hours the store allows', () => {
    expect(span.start).toBe(parseInstant('2026-12-27T10:00:00Z'));
    expect(span.end - span.start).toBe(167 * HOUR);
    expect(withinSpan(now + 400 * HOUR, span)).toBe(span.end);
  });
  it('keeps the hand still on phones and the rule still on wide screens', () => {
    const phone = scaleFor(390, true);
    expect(phone.pxPerHour).toBe(20);
    expect(xOf(now, now, phone, span)).toBe(phone.handX);
    const wide = scaleFor(1024, false);
    expect(wide.whole).toBe(true);
    expect(xOf(span.end, now, wide, span)).toBeCloseTo(1004);
    for (const s of [phone, wide])
      expect(timeAtX(xOf(now + HOUR, now, s, span), now, s, span)).toBeCloseTo(now + HOUR, 3);
  });
  it('starts a whole week at midnight, so that every day is as wide as its tab', () => {
    const all = wholeSpan(span);
    expect(all).toEqual({ start: parseInstant('2026-12-26T23:00:00Z'), end: span.end });
    const s = scaleFor(1024, false, (all.end - all.start) / HOUR);
    const edges = daysIn(span, DEFAULT_POINT).map((d) => xOf(d.start, now, s, all));
    expect(edges[2]! - edges[1]!).toBeCloseTo(edges[1]! - edges[0]!);
    expect(xOf(all.end, now, s, all)).toBeCloseTo(1004);
  });
  it('stops at a turn of the tide within 12 minutes, never farther', () => {
    const turn = parseInstant('2026-12-27T17:59:00Z');
    expect(snap(turn + 11 * MINUTE, [turn])).toEqual({ t: turn, snapped: true });
    expect(snap(turn + 13 * MINUTE, [turn]).snapped).toBe(false);
  });
  it('steps to round times with the keys', () => {
    expect(stepTime(now + 3 * MINUTE, 10 * MINUTE)).toBe(now + 10 * MINUTE);
    expect(stepTime(now, 10 * MINUTE)).toBe(now + 10 * MINUTE);
    expect(stepTime(now + 3 * MINUTE, -10 * MINUTE)).toBe(now);
    expect(stepTime(now, -HOUR)).toBe(span.start);
  });
  it('splits by the days of a clock in Spain, also when it changes', () => {
    const days = daysIn(spanFrom(parseInstant('2026-10-23T08:00:00Z')), DEFAULT_POINT);
    const change = days.find((d) => d.date === '2026-10-25')!;
    expect(change.end - change.start).toBe(25 * HOUR);
    expect(days[0]!.date).toBe('2026-10-23');
  });
  it('covers the time between sunset and sunrise', () => {
    const nights = nightsOf(daysIn(span, DEFAULT_POINT));
    const dark = (iso: string) => nights.some((n) => n.from <= parseInstant(iso) && parseInstant(iso) < n.to);
    expect(dark('2026-12-27T03:00:00Z')).toBe(true);
    expect(dark('2026-12-27T12:00:00Z')).toBe(false);
    expect(dark('2026-12-28T00:00:00Z')).toBe(true);
  });
});

describe('day tabs', () => {
  const [, day] = daysIn(span, DEFAULT_POINT);
  const hours = (score: (h: number) => number, level: SafetyLevel = 'ok', low = false) =>
    forecast(Array.from({ length: 24 }, (_, h) => verdict(day!.start + h * HOUR, score(h), level, low)));
  it('names the best hours of the day', () => {
    const s = summarise(
      day!,
      hours((h) => (h === 8 || h === 9 ? 85 : 50)),
    );
    expect(s.kind === 'window' && s.window.start).toBe(addHours(day!.start, 8));
  });
  it('says when a day is dangerous, flat, unsuitable or unknown', () => {
    expect(
      summarise(
        day!,
        hours(() => 80, 'danger'),
      ).kind,
    ).toBe('danger');
    expect(
      summarise(
        day!,
        hours(() => 60),
      ).kind,
    ).toBe('flat');
    expect(
      summarise(
        day!,
        hours(() => 10),
      ).kind,
    ).toBe('none');
    expect(
      summarise(
        day!,
        hours(() => 80, 'unknown'),
      ).kind,
    ).toBe('noData');
    expect(summarise(day!, null).kind).toBe('noData');
  });
  it('keeps danger over any index', () => {
    expect(markOf(verdict(now, 95, 'danger')).state).toBe('danger');
    expect(markOf(verdict(now, 95, 'unknown')).state).toBe('unknown');
  });
});

describe('the reading in words', () => {
  const series = {
    source: { kind: 'port', portId: 1 },
    datum: 'lat',
    turns: [
      { t: parseInstant('2026-12-27T05:27:00Z'), kind: 'high', height: 3.6 },
      { t: parseInstant('2026-12-27T11:45:00Z'), kind: 'low', height: 0.9 },
      { t: parseInstant('2026-12-27T17:59:00Z'), kind: 'high', height: 3.3 },
    ],
  } as unknown as TideSeries;
  const [i18n, f] = [i18nFor('es'), formatFor('es')];
  it('tells the state of the tide and the next turn', () => {
    const w = tideWords(series, parseInstant('2026-12-27T15:30:00Z'), i18n, f)!;
    expect(w.state).toMatch(/^Marea subiendo, \d,\d\sm$/);
    expect(w.turn).toBe('pleamar 18:59');
    expect(w.next).toBe('pleamar 18:59, en 2\u00a0h\u00a029\u00a0min');
  });
  it('gives no height when the zero is unknown, and marks a model tide', () => {
    const model = { ...series, datum: 'msl', source: { kind: 'model' } } as unknown as TideSeries;
    const w = tideWords(model, parseInstant('2026-12-27T15:30:00Z'), i18n, f)!;
    expect(w.state).toBe('Marea subiendo');
    expect(w.next).toContain('≈');
  });
  it('never says an index beside a danger', () => {
    const t = parseInstant('2026-12-27T15:00:00Z');
    const text = spoken(t, now, { series, forecast: forecast([verdict(t, 90, 'danger')]) }, i18n, f);
    expect(text).toContain('Peligro');
    expect(text).not.toContain('90');
    const good = spoken(t, now, { series, forecast: forecast([verdict(t, 81)]) }, i18n, f);
    expect(good).toContain('Índice 81, confianza media');
  });
});
