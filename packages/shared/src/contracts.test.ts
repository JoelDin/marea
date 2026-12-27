import { describe, expect, it } from 'vitest';
import { type CatchExport, parseCatchExport } from './catchlog.ts';
import { type Messages, compareMessages, isMessageKey } from './i18n.ts';
import { decodeView, encodeView } from './link.ts';
import { worstSafety, zWarningsReport } from './safety.ts';
import { distributePoints } from './scoring.ts';
import { DEFAULT_SETTINGS, readSettings } from './settings.ts';
import { joinSpots, zSpotsCoast, zSpotsConfig, zSpotsSeafloor } from './spots.ts';
import { appError, freshnessOf, isCurrent, validUntil } from './state.ts';
import { zTideSeries } from './tides.ts';
import { parseInstant, HOUR } from './time.ts';
import { utcMs } from './units.ts';
import { frameTransfers, packFlags, unpackFlags } from './worker.ts';
import { VETO_REASONS } from './scoring.ts';
import { SAFETY_LEVELS } from './safety.ts';
import { scoreGridFor } from './geo.ts';
import { parseWith } from './zod.ts';

describe('points of the breakdown', () => {
  it('always add up to the total', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 500; n++) {
      const total = Math.floor(random() * 101);
      const shares = Array.from({ length: 12 }, () => (random() < 0.3 ? 0 : random()));
      const parts = distributePoints(total, shares);
      expect(parts.reduce((a, b) => a + b, 0)).toBe(shares.some((s) => s > 0) ? total : 0);
      parts.forEach((p, i) =>
        expect(p).toBeGreaterThanOrEqual(
          shares[i] === 0 ? 0 : Math.floor((shares[i]! / shares.reduce((a, b) => a + b)) * total),
        ),
      );
      shares.forEach((s, i) => s === 0 && expect(parts[i]).toBe(0));
    }
  });
  it('gives nothing away for a perfect index', () => {
    expect(distributePoints(0, [1, 2])).toEqual([0, 0]);
    expect(distributePoints(5, [0, 0])).toEqual([0, 0]);
  });
});

describe('shareable link', () => {
  const view = {
    point: { lat: 43.73, lon: -7.48 },
    time: parseInstant('2026-12-27T16:40Z'),
    species: 'lubina',
    mode: 'shore',
  } as const;
  it('is short, readable and comes back the same, at the full hour', () => {
    const link = encodeView(view);
    expect(link).toBe('?p=43.7300,-7.4800&t=2026-12-27T16&s=lubina&m=shore');
    expect(decodeView(link)).toEqual({ ...view, time: parseInstant('2026-12-27T16:00Z') });
    expect(encodeView({})).toBe('');
  });
  it('drops only what is wrong', () => {
    expect(decodeView('?p=99,0&t=2026-02-30T10&s=tiburon&m=boat')).toEqual({ mode: 'boat' });
    expect(decodeView('?p=43.7,-7.4<script>&s=any')).toEqual({ species: 'any' });
    expect(decodeView('?t=2026-12-27T25')).toEqual({});
  });
});

describe('settings', () => {
  it('keep good fields and repair bad ones', () => {
    const s = readSettings({ species: 'pulpo', theme: 'neon', lastZoom: 99, mode: 'boat', extra: 1 });
    expect(s).toEqual({ ...DEFAULT_SETTINGS, species: 'pulpo', mode: 'boat' });
    for (const bad of [null, 'x', 3, []]) expect(readSettings(bad)).toEqual(DEFAULT_SETTINGS);
  });
});

describe('catch log file', () => {
  const id = '7b0c9e9e-3f0e-4b53-9a55-0b8f4f6a2f10';
  const photo = '1f0c9e9e-3f0e-4b53-9a55-0b8f4f6a2f11';
  const t = parseInstant('2026-12-27T08:00Z');
  const file: CatchExport = {
    format: 'marea-catch-log',
    version: 1,
    exportedAt: t,
    entries: [
      {
        id, outcome: 'catch', caughtAt: t, createdAt: t, updatedAt: t, species: 'sargo', otherSpecies: null, lengthCm: 27,
        weightKg: null, released: true, mode: 'shore', method: 'float', point: null, placeName: null, notes: '',
        photoIds: [photo], conditions: null,
      },
    ],
    photos: [{ id: photo, type: 'image/webp', base64: 'AAAA' }],
  }; // prettier-ignore
  it('is accepted when complete', () => {
    expect(parseCatchExport(JSON.parse(JSON.stringify(file))).ok).toBe(true);
  });
  it('is refused whole when anything is off', () => {
    expect(parseCatchExport({ ...file, photos: [] }).ok).toBe(false);
    expect(parseCatchExport({ ...file, entries: [...file.entries, ...file.entries] }).ok).toBe(false);
    expect(parseCatchExport({ ...file, photos: [{ ...file.photos[0], type: 'image/svg+xml' }] }).ok).toBe(
      false,
    );
    expect(parseCatchExport({ ...file, version: 2 }).ok).toBe(false);
  });
  it('accepts a blank day, but not one with a fish', () => {
    const blank = { ...file.entries[0]!, outcome: 'blank', lengthCm: null, released: false, photoIds: [] };
    expect(parseCatchExport({ ...file, entries: [blank], photos: [] }).ok).toBe(true);
    expect(parseCatchExport({ ...file, entries: [{ ...blank, lengthCm: 30 }], photos: [] }).ok).toBe(false);
  });
});

describe('states', () => {
  const now = parseInstant('2026-12-27T12:00Z');
  it('age moves from fresh to stale to expired', () => {
    const level = (hours: number) => freshnessOf('weather', utcMs(now - hours * HOUR), now, 'device').level;
    expect([level(-1), level(3), level(5), level(37)]).toEqual(['fresh', 'fresh', 'stale', 'expired']);
  });
  it('offers a retry only when it can help', () => {
    expect(appError('timeout').retryable).toBe(true);
    expect(appError('outsideCoverage').retryable).toBe(false);
  });
  it('unknown safety is worse than caution and better than danger', () => {
    expect(worstSafety(['ok', 'unknown', 'caution'])).toBe('unknown');
    expect(worstSafety(['unknown', 'danger'])).toBe('danger');
    expect(worstSafety([])).toBe('ok');
  });
  it('cannot express failed warnings as an empty list', () => {
    expect(parseWith(zWarningsReport, { status: 'unavailable', warnings: [] }).ok).toBe(false);
  });
  it('ends every verdict at the next full hour or at the first hard age', () => {
    const at = parseInstant('2026-12-27T12:20Z');
    const fresh = { kind: 'weather', fetchedAt: at } as const;
    expect(validUntil(at, [fresh])).toBe(parseInstant('2026-12-27T13:00Z'));
    expect(validUntil(parseInstant('2026-12-27T12:00Z'), [])).toBe(parseInstant('2026-12-27T13:00Z'));
    const old = { kind: 'weather', fetchedAt: utcMs(at - 36 * HOUR + 60_000) } as const;
    expect(validUntil(at, [fresh, old])).toBe(at + 60_000);
    expect(isCurrent({ validUntil: at }, at)).toBe(false);
  });
});

describe('tide series', () => {
  const series = (turns: unknown) => ({
    source: { kind: 'port', portId: 6 }, datum: 'lat', turns, from: 0, to: 1, fetchedAt: 0, origin: 'sample',
  }); // prettier-ignore
  it('must alternate and move forward', () => {
    const low = { t: 0, kind: 'low', height: 0.6 };
    expect(parseWith(zTideSeries, series([low, { t: 9, kind: 'high', height: 4.3 }])).ok).toBe(true);
    expect(parseWith(zTideSeries, series([low, { t: 9, kind: 'low', height: 0.4 }])).ok).toBe(false);
    expect(parseWith(zTideSeries, series([{ t: 9, kind: 'high', height: 4 }, low])).ok).toBe(false);
  });
});

describe('worker messages', () => {
  it('packs every veto and safety level', () => {
    for (const veto of [null, ...VETO_REASONS])
      for (const safety of SAFETY_LEVELS)
        for (const outOfReach of [true, false])
          for (const notRecommended of [true, false]) {
            const f = packFlags(veto, safety, outOfReach, notRecommended);
            expect(f).toBeLessThan(256);
            expect(unpackFlags(f)).toEqual({ veto, safety, outOfReach, notRecommended });
          }
  });
  it('lists the buffers of a frame once each', () => {
    const grid = scoreGridFor({ west: -7.5, south: 43.7, east: -7.4, north: 43.8 }, 11, 'draft');
    const a = () => new Uint8Array(4);
    const frame = {
      epoch: 1,
      grid,
      t: utcMs(0),
      score: a(),
      confidence: a(),
      flags: a(),
      species: null,
      drawn: null,
      partial: false,
      validUntil: utcMs(1),
    };
    expect(new Set(frameTransfers(frame)).size).toBe(3);
  });
});

describe('spots', () => {
  it('join their three files and leave out any without ground facts', () => {
    const spot = (id: string) => ({
      id, mode: 'shore', lat: 43.7, lon: -7.5, label: { kind: 'place', placeId: 'p', name: 'Punta' }, near: null,
      tidePortId: 6, access: ['unverified'],
    }); // prettier-ignore
    const head = { version: 1, attribution: [] };
    const config = parseWith(zSpotsConfig, {
      ...head, areaName: { es: 'Galicia', gl: 'Galicia', en: 'Galicia' }, spots: [spot('punta'), spot('sin-datos')],
    }); // prettier-ignore
    const floor = parseWith(zSpotsSeafloor, {
      ...head,
      spots: { punta: { depth: 6, slopeDeg: 2, reliefNearM: null, reliefWideM: 1, seabed: 'rock', smoothed: true, depthSource: 'emodnet' } },
    }); // prettier-ignore
    const coast = parseWith(zSpotsCoast, {
      ...head,
      spots: { punta: { state: 'sea', zone: 'none', shoreDistanceM: 100, toShore: 180, exposure: 0.7, headland: 0.4, maskFromDepth: false } },
    }); // prettier-ignore
    if (!config.ok || !floor.ok || !coast.ok) throw new Error('bad sample');
    const joined = joinSpots(config.value, floor.value, coast.value);
    expect(joined.map((s) => s.spot.id)).toEqual(['punta']);
    expect(joined[0]!.ground).toMatchObject({
      depth: 6,
      smoothedSeafloor: true,
      exposure: 0.7,
      toShore: 180,
    });
  });
});

describe('message keys', () => {
  it('follow the convention', () => {
    expect(isMessageKey('sheet.tide.nextHigh')).toBe(true);
    for (const bad of ['sheet', 'other.key', 'sheet.Tide', 'sheet.tide-next', 'sheet..x'])
      expect(isMessageKey(bad)).toBe(false);
  });
  it('compare a translation with the Spanish source', () => {
    const es: Messages = { 'ui.close': 'Cerrar', 'log.count.other': '{count} capturas' };
    expect(compareMessages(es, { 'ui.close': 'Pechar', 'log.count.other': '{count} capturas' })).toEqual([]);
    expect(compareMessages(es, { 'log.count.other': 'capturas', 'ui.extra': 'x' })).toEqual([
      'ui.close: missing',
      'log.count.other: placeholders differ',
      'ui.extra: not in source',
    ]);
  });
});
