import { DEFAULT_SETTINGS, HOUR, type Meta, addHours, parseInstant } from '@marea/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { distanceOrigin, linkNotice } from './selectors.ts';
import { useApp } from './store.ts';

const now = parseInstant('2026-12-27T10:20Z');
const initial = useApp.getState();
const meta: Meta = {
  version: 't',
  mode: 'mock',
  now,
  fixedNow: now,
  budgetExhausted: false,
  basemapTiles: '/basemap/tiles.json',
};

describe('app store', () => {
  beforeEach(() => {
    useApp.setState(initial, true);
    useApp.getState().restore(DEFAULT_SETTINGS, {});
    useApp.getState().setMeta(meta);
  });

  it('uses the frozen clock of demo and mock modes', () => {
    useApp.getState().tick(addHours(now, 500));
    expect(useApp.getState().now).toBe(now);
    expect(useApp.getState().time).toBe(parseInstant('2026-12-27T10:00Z'));
  });

  it('stays in the present when the device corrects its clock, and keeps an hour that was chosen', () => {
    useApp.setState({ meta: null });
    useApp.getState().tick(addHours(now, 4));
    useApp.getState().tick(now);
    expect(useApp.getState().time).toBe(parseInstant('2026-12-27T10:00Z'));
    useApp.getState().setTime(addHours(now, 6), false);
    const chosen = useApp.getState().time;
    useApp.getState().tick(addHours(now, 1));
    expect(useApp.getState().time).toBe(chosen);
  });

  it('never shows a time outside the 168 hours', () => {
    useApp.getState().setTime(addHours(now, 400), true);
    expect(useApp.getState().time).toBe(parseInstant('2026-12-27T10:00Z') + 167 * HOUR);
    useApp.getState().setTime(addHours(now, -5), false);
    expect(useApp.getState().time).toBe(parseInstant('2026-12-27T10:00Z'));
  });

  it('says when a shared link asks for an hour that is over, instead of moving it in silence', () => {
    const link = { time: addHours(now, -48), point: { lat: 43.6, lon: -7.3 }, species: 'sargo' } as const;
    useApp.getState().restore(DEFAULT_SETTINGS, link);
    useApp.getState().setMeta(meta);
    expect(useApp.getState()).toMatchObject({
      time: parseInstant('2026-12-27T10:00Z'),
      openingPoint: link.point,
      settings: { species: 'sargo', speciesChosen: true },
    });
    expect(linkNotice(useApp.getState())).toEqual({ asked: link.time, status: 'past' });
    useApp.getState().setTime(addHours(now, 2), false);
    expect(linkNotice(useApp.getState())).toBeNull();
  });

  it('keeps an hour of the link that is still offered', () => {
    const time = parseInstant('2026-12-28T06:00Z');
    useApp.getState().restore(DEFAULT_SETTINGS, { time });
    useApp.getState().setMeta(meta);
    expect(useApp.getState()).toMatchObject({ time });
    expect(linkNotice(useApp.getState())).toBeNull();
  });

  it('measures distances from the user, or from where the map opened', () => {
    useApp.getState().updateSettings({ lastPoint: { lat: 43, lon: -9 } });
    expect(distanceOrigin(useApp.getState())).toEqual({
      kind: 'mapAtOpening',
      point: DEFAULT_SETTINGS.lastPoint,
    });
    useApp.getState().setUserLocation({ lat: 43.4, lon: -8.4 });
    expect(distanceOrigin(useApp.getState()).kind).toBe('user');
  });

  it('opens a panel over the map from any view', () => {
    useApp.getState().navigate('log');
    useApp.getState().openPanel({ kind: 'ranking', period: 'week' });
    expect(useApp.getState().view).toBe('map');
  });
});
