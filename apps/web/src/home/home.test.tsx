import {
  type Freshness,
  type HomeAnswer,
  type RankedSpot,
  type SafetyOutlook,
  type SafetyResult,
  DEFAULT_SETTINGS,
  HOUR,
  appError,
  err,
  ok,
  utcMs,
} from '@marea/shared';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ServicesContext } from '../app/services.ts';
import { useShell } from '../app/shell.ts';
import { Shell } from '../app/Shell.tsx';
import { useApp } from '../app/store.ts';
import { type PointForecast, type Services } from '../contracts.ts';
import { formatFor, i18nFor } from '../i18n/index.ts';
import { createScoreClient } from '../score/client.ts';
import { fakeData, fakeWorkers } from '../score/testing.ts';
import { type PlateView, type Question, plateOf } from './answer.ts';
import { type Home, agreed } from './load.ts';
import { type SeaHour, calmestReason, seaAhead, seaAreas, seaDays, seaLine, seaTop } from './sea.ts';

const NOW = utcMs(Date.parse('2026-12-27T10:00Z'));
const at = (h: number) => utcMs(NOW + h * HOUR);
const FRESH: Freshness = { level: 'fresh', fetchedAt: NOW, ageMs: 60_000, via: 'network' };
const i18n = i18nFor('es');
const f = formatFor('es', 'kmh');
const ask: Question = { now: NOW, mode: 'shore', any: true, maxDistanceKm: 30 };

const safety = (level: SafetyResult['level'], value = 3.1): SafetyResult => ({
  level,
  warningsChecked: true,
  reasons:
    level === 'ok'
      ? []
      : [
          {
            cause: 'waveHeight',
            level,
            message: { key: 'safety.waveHeight', params: { value: '3,1 m', limit: '2,5 m' } },
            decidedBy: { value, limit: 2.5, t: NOW },
          },
        ],
}) as unknown as SafetyResult; // prettier-ignore
const outlook: SafetyOutlook = {
  mode: 'shore', from: NOW, to: at(168), hours: { ok: 0, caution: 0, danger: 168, unknown: 0 },
  mainCause: 'waveHeight', worst: { t: at(90), waveHeightM: 9.1 }, calmest: { t: at(66), waveHeightM: 3.7, level: 'danger' },
  firstUsable: null, trend: 'falling', waveLimitM: 2.5,
} as unknown as SafetyOutlook; // prettier-ignore
const spot = { id: 'a', lat: 43.7, lon: -7.4, label: { kind: 'place', name: 'Cabo de San Cibrao' }, near: 'Cervo', access: ['unverified'], mode: 'shore' }; // prettier-ignore
const window = (from: number, to: number, band = 'high', level: SafetyResult['level'] = 'ok') => ({
  start: at(from), end: at(to), peak: at(from), score: 80, species: 'lubina', confidence: { band, value: 0.8, causes: [] }, safety: safety(level),
}); // prettier-ignore
const go = (from: number, to: number, band?: string, level?: SafetyResult['level']) =>
  ({ kind: 'go', spot, window: window(from, to, band, level), isNow: from === 0, equivalentSpots: 1 }) as unknown as HomeAnswer; // prettier-ignore
const home = (answer: HomeAnswer, now: SafetyResult | null, someNow: boolean | null = false): Home => ({
  ranking: { ranked: [] as RankedSpot[], groupSizes: [], excluded: {}, answer, validUntil: at(1) },
  freshness: FRESH,
  someNow,
  forecast: now && ({
    hours: [{ t: NOW, shown: { waveHeightM: 1.4, wavePeriodS: 12 }, verdicts: [{ recommendation: { allowed: false, safety: now } }] }],
    tides: null, outlook,
  } as unknown as PointForecast),
  seaOf: null,
  proposed: null,
}); // prettier-ignore
const plate = (h: Home, over: Partial<Question> = {}, fresh = FRESH) =>
  // Thin and hard spaces are how numbers are set, not what this is about.
  JSON.parse(
    JSON.stringify(plateOf(h, fresh, { ...ask, ...over }, i18n, f)).replace(/[\u00a0\u202f\u2009]/g, ' '),
  ) as PlateView;

describe('the plate', () => {
  it('says when, where, how sure and the sea of now', () => {
    const p = plate(home(go(5, 7), safety('ok'), true));
    expect(p).toMatchObject({
      tone: 'plain',
      level: 'ok',
      when: '16–18 h',
      label: 'Mejor hoy · Lubina',
      place: 'Cabo de San Cibrao',
      band: 'high',
    });
    expect(p.safety).toMatch(/^Mar dentro del límite: 1,4/);
    expect(p.spoken).toMatch(/Mejor hoy, de 16 a 18 h, en Cabo de San Cibrao\. Lubina\. Confianza alta/);
  });
  it('doubts aloud with low confidence', () => {
    expect(plate(home(go(5, 7, 'low'), safety('ok'), true))).toMatchObject({
      when: '≈16–18 h',
      label: 'Quizá hoy · Lubina',
    });
  });
  it('turns to danger and leaves the later window in second place', () => {
    const p = plate(home(go(5, 7, 'high', 'caution'), safety('danger')));
    expect(p).toMatchObject({
      tone: 'danger',
      headline: 'Ahora no recomendamos pescar desde costa',
      after: 'Después: 16–18 h en Cabo de San Cibrao, con precaución',
    });
    expect(p.tone === 'danger' && p.cause).toMatch(/Olas de 3,1.m\. Nuestro límite, no oficial, es 2,5.m\./);
  });
  it('speaks of the whole day when the window is another day', () => {
    expect(plate(home(go(29, 31), safety('danger')))).toMatchObject({
      headline: 'Hoy no recomendamos pescar desde costa',
    });
  });
  it('keeps the answer when only its spot is dangerous now', () => {
    const p = plate(home(go(5, 7), safety('danger'), true));
    expect(p).toMatchObject({ tone: 'plain', level: 'danger' });
    expect(p.safety).toMatch(/^Peligro ahora en esta zona/);
  });
  it('never calls an unseen sea safe', () => {
    expect(plate(home(go(5, 7), null, true))).toMatchObject({
      level: 'unknown',
      safety: 'Seguridad sin comprobar',
    });
  });
  it('says so when the warnings could not be read', () => {
    const p = plate(home(go(5, 7), { ...safety('ok'), warningsChecked: false }, true));
    expect(p.safety).toMatch(/avisos oficiales sin comprobar$/);
  });
  it('proposes nothing in a week over the limit, and does not send anybody to a boat', () => {
    const p = plate(home({ kind: 'noSafeWindow', outlook, lessExposed: [] }, safety('danger')));
    expect(p).toMatchObject({ tone: 'danger', headline: 'Esta semana no recomendamos pescar desde costa' });
    expect(p).not.toHaveProperty('after');
    expect(p.spoken).not.toMatch(/barco/);
  });
  it('is not danger when the data are missing', () => {
    const unknown = { ...outlook, hours: { ...outlook.hours, danger: 0, unknown: 168 } };
    const p = plate(home({ kind: 'noSafeWindow', outlook: unknown, lessExposed: [] }, null));
    expect(p).toMatchObject({ tone: 'plain', level: 'unknown', when: 'No recomendamos ninguna zona' });
  });
  it('proposes nothing from an expired forecast', () => {
    const p = plate(home(go(5, 7), safety('ok'), true), {}, { ...FRESH, level: 'expired', ageMs: 72 * HOUR });
    expect(p).toMatchObject({ level: 'unknown', when: 'Previsión caducada' });
    expect(p.spoken).not.toMatch(/Cibrao|dentro del límite/);
  });
  it('proposes nothing that the map and the sheet of the spot show as blocked', () => {
    const h = home(go(0, 2), safety('danger'));
    expect(agreed(h.ranking, h.forecast!).answer).toMatchObject({ kind: 'nothingSuitable' });
    const later = home(go(5, 7), safety('danger'));
    expect(agreed(later.ranking, later.forecast!)).toBe(later.ranking);
  });
  it('names the distance that found no spot', () => {
    expect(plate(home({ kind: 'noSpots' }, null), { maxDistanceKm: 5 }).spoken).toMatch(
      /Ninguna zona a menos de 5.km/,
    );
  });
});

describe('the sea of the week', () => {
  const hours: SeaHour[] = [2, 3, null, 4, 1].map((height, i) => ({
    t: at(i),
    height,
    blocked: height !== 1,
  }));
  it('leaves a gap where data are missing', () => {
    expect(seaLine(hours, 5)).toBe('M0 3.00L1 2.00M3 1.00L4 4.00');
    expect(seaAreas(hours, 5, true)).toHaveLength(2);
    expect(seaAreas(hours, 5, false)).toHaveLength(1);
    expect(seaTop(hours, 2.5)).toBe(5);
  });
  it('splits the days in local time', () => {
    const day = Array.from({ length: 30 }, (_, i) => ({ t: at(i), height: i, blocked: false }));
    expect(seaDays(day).map((d) => [d.low, d.high])).toEqual([
      [0, 12],
      [13, 29],
    ]);
  });
  it('does not say it is easing with the worst still to come', () => {
    expect(seaAhead(outlook, hours)).toMatchObject({ kind: 'worse' });
    expect(seaAhead({ ...outlook, worst: { t: at(1), waveHeightM: 4 } }, hours)).toEqual({ kind: 'falling' });
  });
  it('says why the calmest hour is not proposed', () => {
    expect(calmestReason(outlook, null)).toEqual({ kind: 'over' });
  });
});

const initial = useApp.getInitialState();
describe('on screen, with the real engine', () => {
  beforeEach(() => {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    vi.stubGlobal('matchMedia', () => ({
      matches: false,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    useApp.setState({ ...initial, now: NOW, time: NOW }, true);
    useShell.setState({ sheet: 'low', dialog: null });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const services = async (score?: Services['score']) => {
    const { client } = await fakeData();
    const none = () => Promise.resolve(ok([]));
    return {
      data: { ...client, gazetteer: () => Promise.resolve(err(appError('internal'))) },
      score: score ?? createScoreClient(client, fakeWorkers().make),
      device: { favourites: none, catches: none, subscribe: () => () => undefined },
      areas: { list: () => Promise.resolve([]) },
    } as unknown as Services;
  };
  const show = (s: Services) =>
    render(
      <ServicesContext value={s}>
        <Shell />
      </ServicesContext>,
    );
  it('answers, asks for the species once and remembers it', async () => {
    show(await services());
    const plateRegion = screen.getByRole('region', { name: 'Respuesta' });
    await waitFor(() => expect(plateRegion.textContent).toMatch(/límite|recomendamos|Precaución/), {
      timeout: 20_000,
    });
    fireEvent.click(await screen.findByRole('button', { name: 'Lubina' }, { timeout: 5000 }));
    expect(useApp.getState().settings).toMatchObject({
      species: 'lubina',
      speciesChosen: true,
      mode: 'shore',
    });
    expect(screen.queryByText('¿Qué quieres pescar?')).toBeNull();
  }, 30_000);
  it('fails without recommending, and asks again', async () => {
    const rank = vi.fn(() => Promise.resolve(err(appError('upstreamDown'))));
    useApp.setState({ settings: { ...DEFAULT_SETTINGS, speciesChosen: true } });
    show(await services({ rank, point: rank } as unknown as Services['score']));
    const plate = screen.getByRole('region', { name: 'Respuesta' });
    const retry = await within(plate).findByRole('button', { name: 'Reintentar' }, { timeout: 5000 });
    expect(plate.textContent).toMatch(/Seguridad sin comprobar.*No recomendamos ninguna zona/);
    const before = rank.mock.calls.length;
    act(() => fireEvent.click(retry));
    await waitFor(() => expect(rank.mock.calls.length).toBeGreaterThan(before));
  });
});
