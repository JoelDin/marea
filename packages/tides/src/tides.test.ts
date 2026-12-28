import { readFileSync } from 'node:fs';
import {
  type CivilDate,
  type TideSeries,
  type TideTurn,
  HOUR,
  MINUTE,
  modelSeaLevel,
  parseInstant,
  parseOpenMeteoGmt,
  toCivil,
  utcMs,
  zTideSeries,
} from '@marea/shared';
import { describe, expect, it } from 'vitest';
import {
  chooseShift,
  estimateShift,
  modelMean,
  nearestTidePort,
  parseTideTable,
  tideAt,
  tideCoefficient,
  turnsFromModel,
} from './index.ts';

const read = (path: string): unknown =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/${path}`, import.meta.url), 'utf8'));
const table = (file: string, portId: number, first: string, last: string): TideTurn[] => {
  const r = parseTideTable(read(`meteogalicia/${file}.json`), {
    portId,
    first: first as CivilDate,
    last: last as CivilDate,
  });
  if (!r.ok) throw new Error(`${file} was rejected`);
  return r.value;
};
const series = (portId: number, turns: TideTurn[]): TideSeries => ({
  source: { kind: 'port', portId },
  datum: 'lat',
  turns,
  from: turns[0]!.t,
  to: turns.at(-1)!.t,
  fetchedAt: utcMs(0),
  origin: 'sample',
});
const at = (iso: string) => parseInstant(iso);
const WEEK = ['2026-12-27', '2027-01-02'] as const;

interface RawTable {
  mareas: {
    data: string;
    idPorto: number;
    listaMareas: { hora: string; altura: number; idTipoMarea: number }[];
  }[];
}

describe('MeteoGalicia table', () => {
  it.each([
    ['A Coruña', 'mareas-coruna-2026-12-27_2027-01-02', 1],
    ['Vigo', 'mareas-vigo-2026-12-27_2027-01-02', 3],
    ['Foz', 'mareas-foz-2026-12-27_2027-01-02', 6],
  ])('keeps every time of %s to the minute', (_name, file, portId) => {
    const raw = read(`meteogalicia/${file}.json`) as RawTable;
    const printed = raw.mareas.flatMap((d) => d.listaMareas.map((m) => [m.hora, m.altura, m.idTipoMarea]));
    const shown = table(file, portId, ...WEEK).map((x) => {
      const c = toCivil(x.t);
      const pad = (n: number) => String(n).padStart(2, '0');
      return [`${pad(c.hour)}:${pad(c.minute)}`, x.height, x.kind === 'high' ? 1 : 0];
    });
    expect(shown).toEqual(printed);
    expect(shown.length).toBeGreaterThan(24);
  });
  it('reads summer and winter time', () => {
    expect(table('mareas-foz-2026-12-27_2027-01-02', 6, ...WEEK)[0]!.t).toBe(at('2026-12-26T23:05Z'));
    const june = table('mareas-coruna-june-2026', 1, '2026-06-01', '2026-06-30');
    const raw = read('meteogalicia/mareas-coruna-june-2026.json') as RawTable;
    expect(june[0]!.t).toBe(at(`2026-06-01T${raw.mareas[0]!.listaMareas[0]!.hora}+02:00`));
  });
  it.each([
    ['autumn', '2026-10-24', '2026-10-26'],
    ['spring', '2026-03-28', '2026-03-30'],
  ])('keeps real tide spacing over the %s clock change', (name, first, last) => {
    const turns = table(`mareas-coruna-dst-${name}-${first}_${last.slice(-2)}`, 1, first, last);
    const gaps = turns.slice(1).map((x, i) => (x.t - turns[i]!.t) / MINUTE);
    expect(Math.min(...gaps)).toBeGreaterThan(340);
    expect(Math.max(...gaps)).toBeLessThan(400);
  });

  const day = (date: string, rows: [string, number, number][]) => ({
    data: `${date}T00:00:00`,
    idPorto: 1,
    listaMareas: rows.map(([hora, altura, idTipoMarea]) => ({ hora, altura, idTipoMarea })),
  });
  const parse = (mareas: unknown, first: string, last = first) =>
    parseTideTable({ mareas }, { portId: 1, first: first as CivilDate, last: last as CivilDate });

  it('chooses the reading of a repeated hour that fits its neighbours', () => {
    const night = (hora: string, before: string, after: string) =>
      parse(
        [
          day('2026-10-24', [['14:00', 1, 0], [before, 3, 1]]),
          day('2026-10-25', [[hora, 1, 0], [after, 3, 1]]),
        ],
        '2026-10-24',
        '2026-10-25',
      ); // prettier-ignore
    const early = night('02:30', '20:18', '07:42');
    const late = night('02:30', '21:18', '08:42');
    expect(early.ok && early.value[2]!.t).toBe(at('2026-10-25T00:30Z'));
    expect(late.ok && late.value[2]!.t).toBe(at('2026-10-25T01:30Z'));
  });
  it('rejects an hour that did not exist', () => {
    expect(parse([day('2026-03-29', [['02:30', 1, 0], ['09:00', 3, 1]])], '2026-03-29').ok).toBe(false); // prettier-ignore
  });
  it('rejects incomplete, foreign and impossible tables', () => {
    const good = day('2026-12-27', [['06:00', 4, 1], ['12:15', 1, 0]]); // prettier-ignore
    expect(parse([good], '2026-12-27').ok).toBe(true);
    expect(parse([good], '2026-12-27', '2026-12-28').ok).toBe(false);
    expect(parse([{ ...good, idPorto: 3 }], '2026-12-27').ok).toBe(false);
    expect(parse([], '2026-12-27').ok).toBe(false);
    expect(parse('<html>', '2026-12-27').ok).toBe(false);
    expect(parse([day('2026-12-27', [['06:00', 4, 1], ['12:15', 1, 1]])], '2026-12-27').ok).toBe(false); // prettier-ignore
    expect(parse([day('2026-12-27', [['06:00', 1, 1], ['12:15', 4, 0]])], '2026-12-27').ok).toBe(false); // prettier-ignore
  });
});

describe('curve', () => {
  const foz = series(6, table('mareas-foz-2026-12-27_2027-01-02', 6, ...WEEK));

  it('passes through the turns and the middle', () => {
    const [low, high] = [foz.turns[0]!, foz.turns[1]!];
    expect(tideAt(foz, low.t)).toMatchObject({
      level: { datum: 'lat', height: expect.closeTo(0.6, 9) as number },
      phase: 'slackLow',
      cycle: 0,
      rate: 0,
    });
    const mid = tideAt(foz, utcMs((low.t + high.t) / 2))!;
    expect(mid.level.height).toBeCloseTo(2.45, 9);
    expect(mid).toMatchObject({ phase: 'rising', cycle: 0.25 });
    expect(mid.rangeM).toBeCloseTo(3.7, 9);
  });
  it('has the rate of its own slope, positive while rising', () => {
    for (let t = foz.from + 7 * MINUTE; t < foz.to - HOUR; t += 47 * MINUTE) {
      const a = tideAt(foz, utcMs(t - 1000))!;
      const b = tideAt(foz, utcMs(t + 1000))!;
      const now = tideAt(foz, utcMs(t))!;
      if (a.previous !== b.previous) continue;
      expect(now.rate).toBeCloseTo((b.level.height - a.level.height) * 1800, 3);
      expect(Math.sign(now.rate)).toBe(now.next.kind === 'high' ? 1 : -1);
      expect(now.cycle).toBeGreaterThanOrEqual(0);
      expect(now.cycle).toBeLessThanOrEqual(1);
    }
  });
  it('is slack within 20 minutes of a turn and runs on both sides', () => {
    const high = foz.turns[1]!;
    const phase = (minutes: number) => tideAt(foz, utcMs(high.t + minutes * MINUTE))!.phase;
    expect([-21, -20, 0, 20, 21].map(phase)).toEqual([
      'rising',
      'slackHigh',
      'slackHigh',
      'slackHigh',
      'falling',
    ]);
  });
  it('answers null outside the series, never a guess', () => {
    expect(tideAt(foz, utcMs(foz.from - 1))).toBeNull();
    expect(tideAt(foz, foz.to)).not.toBeNull();
    expect(tideAt(foz, utcMs(foz.to + 1))).toBeNull();
    expect(tideAt({ ...foz, turns: [] }, foz.from)).toBeNull();
  });
});

describe('coefficient', () => {
  // Published for Brest on 27 to 31 December 2026: 96, 93, 89, 84, 78, 73, 67, 61, 55, 51. One day of table is
  // lost at each end because its neighbours are unknown.
  it.each([
    ['mareas-coruna-2026-12-27_2027-01-02', 1],
    ['mareas-vigo-2026-12-27_2027-01-02', 3],
    ['mareas-foz-2026-12-27_2027-01-02', 6],
  ])('is within 8 of Brest with %s', (file, port) => {
    const s = series(port, table(file, port, ...WEEK));
    const noon = (d: number) => tideCoefficient(s, at(`2026-12-${d}T18:00Z`))!.value;
    const published = [
      [28, 84],
      [29, 73],
      [30, 61],
      [31, 51],
    ] as const;
    for (const [d, brest] of published) expect(Math.abs(noon(d) - brest)).toBeLessThanOrEqual(8);
  });
  it('gives rounded values, bands and the real range', () => {
    const s = series(1, table('mareas-coruna-june-2026', 1, '2026-06-01', '2026-06-30'));
    const seen = new Set<string>();
    for (let d = 3; d < 28; d++) {
      const c = tideCoefficient(s, at(`2026-06-${String(d).padStart(2, '0')}T12:00Z`))!;
      expect(c.value % 5).toBe(0);
      expect(c.rangeM).toBeGreaterThan(0.8);
      expect(c.band).toBe(c.value < 45 ? 'veryNeap' : c.value < 70 ? 'neap' : c.value < 95 ? 'spring' : 'verySpring'); // prettier-ignore
      seen.add(c.band);
    }
    expect(seen.size).toBeGreaterThan(2);
  });
  it('is null at the ends, for A Guarda and for model series', () => {
    const turns = table('mareas-coruna-2026-12-27_2027-01-02', 1, ...WEEK);
    const middle = turns[12]!.t;
    expect(tideCoefficient(series(1, turns), turns[0]!.t)).toBeNull();
    expect(tideCoefficient(series(10, turns), middle)).toBeNull();
    const model: TideSeries = {
      ...series(1, turns),
      source: { kind: 'model', lat: 43, lon: -8, shiftMinutes: 29, shiftSource: 'default' },
    };
    expect(tideCoefficient(model, middle)).toBeNull();
    expect(tideCoefficient({ ...series(1, turns), turns: [] }, middle)).toBeNull();
  });
});

describe('nearest port', () => {
  it('uses Foz off Xove, skips Gijón and stops at the edge of Galicia', () => {
    expect(nearestTidePort({ lat: 43.73, lon: -7.48 })?.id).toBe(6);
    expect(nearestTidePort({ lat: 43.6, lon: -6.8 })?.id).toBe(6);
    expect(nearestTidePort({ lat: 42.24, lon: -8.76 })?.id).toBe(3);
    expect(nearestTidePort({ lat: 48.38, lon: -4.5 })).toBeNull();
  });
});

describe('turning points from the model', () => {
  type Answer = { hourly: { time: string[]; sea_level_height_msl: (number | null)[] } };
  const levels = (a: Answer) =>
    a.hourly.time.map((t, i) => {
      const v = a.hourly.sea_level_height_msl[i]!;
      return { t: parseOpenMeteoGmt(t), level: v === null ? null : modelSeaLevel(v) };
    });
  const june = levels(read('open-meteo/marine-sealevel-history-30d-coruna.json') as Answer);
  const juneTable = table('mareas-coruna-june-2026', 1, '2026-06-01', '2026-06-30');
  const mean = modelMean(june, utcMs(june.at(-1)!.t))!;
  const options = { mean30d: mean, mslAboveLat: 2.23, shiftMinutes: 0 };

  it('measures the shift again from a month of table', () => {
    const shift = estimateShift(turnsFromModel(june, options), juneTable)!;
    expect(shift).toBeGreaterThan(24);
    expect(shift).toBeLessThan(34);
  });
  it('comes within minutes and decimetres of the table once corrected', () => {
    const [coruna] = read('open-meteo/marine-sealevel-aligned-coruna-vigo-foz.json') as Answer[];
    const turns = turnsFromModel(levels(coruna!), { ...options, shiftMinutes: 29 });
    const real = table('mareas-coruna-2026-12-27_2027-01-02', 1, ...WEEK);
    expect(turns.length).toBeGreaterThan(24);
    for (const x of turns) {
      const near = real
        .filter((r) => r.kind === x.kind)
        .sort((a, b) => Math.abs(a.t - x.t) - Math.abs(b.t - x.t));
      expect(Math.abs(near[0]!.t - x.t) / MINUTE).toBeLessThan(12);
      expect(Math.abs(near[0]!.height - x.height)).toBeLessThan(0.45);
    }
  });
  it('gives no shift from too few tides and the default from a strange one', () => {
    const few = turnsFromModel(june.slice(0, 48), options);
    expect(estimateShift(few, juneTable)).toBeNull();
    expect(chooseShift([null, null])).toEqual({ shiftMinutes: 0, shiftSource: 'default' });
    expect(chooseShift([28.7, 29.4])).toEqual({ shiftMinutes: 29, shiftSource: 'calibrated' });
    // Measured the day after the provider corrected its times.
    expect(chooseShift([-1.35, -2.14])).toEqual({ shiftMinutes: -2, shiftSource: 'calibrated' });
    expect(chooseShift([28.7, -40])).toEqual({ shiftMinutes: 0, shiftSource: 'default' });
    expect(chooseShift([null, 31])).toEqual({ shiftMinutes: 31, shiftSource: 'calibrated' });
  });

  const hourly = (values: (number | null)[]) =>
    values.map((v, i) => ({ t: utcMs(i * HOUR), level: v === null ? null : modelSeaLevel(v) }));
  const wave = (n: number, f = 1) =>
    Array.from({ length: n }, (_, i) => f * Math.sin((2 * Math.PI * (i + 0.3)) / 12.42));
  const turnsOf = (values: (number | null)[]) =>
    turnsFromModel(hourly(values), { mean30d: modelSeaLevel(0), mslAboveLat: null, shiftMinutes: 0 });
  const valid = (turns: TideTurn[]) =>
    zTideSeries.safeParse({ ...series(1, turns), from: 0, to: 1, datum: 'msl' }).success;

  it('does not join turns across a gap', () => {
    const values: (number | null)[] = wave(200);
    values[60] = null;
    const turns = turnsOf(values);
    expect(turns[0]!.t).toBeGreaterThan(60 * HOUR);
    expect(turns.length).toBeGreaterThan(20);
    expect(turnsOf([null, null])).toEqual([]);
  });
  it('reads a flat top as one turn in its middle', () => {
    expect(turnsOf([0, 1, 2, 2, 1, 0])).toEqual([{ t: 2.5 * HOUR, kind: 'high', height: 2 }]);
  });
  it('drops ripples and still alternates', () => {
    const noisy = wave(300, 0.3).map((v, i) => v + (i % 2 ? 0.05 : -0.05));
    const turns = turnsOf(noisy);
    expect(turns.length).toBeGreaterThan(40);
    expect(turns.length).toBeLessThan(52);
    expect(valid(turns)).toBe(true);
  });
  it('has no mean without most of the 30 days', () => {
    expect(modelMean(june.slice(0, 400), utcMs(june[399]!.t))).toBeNull();
  });
});
