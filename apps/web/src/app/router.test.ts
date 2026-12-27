import { utcMs } from '@marea/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { addressOf, parseRoute, startRouter } from './router.ts';
import { useApp } from './store.ts';

const now = utcMs(Date.parse('2026-12-27T10:20Z'));
const initial = useApp.getInitialState();
const cabo = { lat: 43.73, lon: -7.48 };
let stop: () => void;
beforeEach(() => {
  history.replaceState(null, '', '/');
  useApp.setState(initial, true);
  useApp.getState().tick(now);
  stop = startRouter();
});
afterEach(() => stop());
const go = () => location.pathname + location.search;

describe('router', () => {
  it('reads back every address it writes', () => {
    const s = useApp.getState();
    for (const open of [
      () => s.openPanel({ kind: 'place', point: cabo, name: null }),
      () => s.openPanel({ kind: 'ranking', period: 'week' }),
      () => s.openPanel({ kind: 'compare', points: [cabo, { lat: 43.1, lon: -9.2 }] }),
      () => s.navigate('settings'),
    ]) {
      open();
      const route = parseRoute(location.pathname, location.search);
      const { view, panel } = useApp.getState();
      expect(route.view).toBe(view);
      if (view === 'map') expect(route.panel).toEqual(panel);
    }
  });
  it('writes the hour only when it is not the current one', () => {
    expect(addressOf(useApp.getState())).toBe('/');
    useApp.getState().setTime(utcMs(Date.parse('2026-12-27T15:00Z')), false);
    expect(go()).toContain('t=2026-12-27T1');
  });
  it('opens the app with a broken address, never an error', () => {
    for (const bad of ['?p=99,200', '?p=a,b&t=nunca&s=tiburon&m=avion', '?t=2026-13-45T99', '?p='])
      expect(parseRoute('/loquesea', bad)).toMatchObject({ view: 'map', panel: { kind: 'home' } });
  });
  it('says so when Back returns to an hour that is over', () => {
    history.replaceState(null, '', '/?p=43.7300,-7.4800&t=2026-12-25T16');
    dispatchEvent(new PopStateEvent('popstate'));
    const s = useApp.getState();
    expect(s.panel).toMatchObject({ kind: 'place', point: cabo });
    expect(s.time).toBeGreaterThanOrEqual(now - 3_600_000);
    expect(s.linkTime).not.toBeNull();
  });
  it('adds one step to the history per panel and none per hour', () => {
    const before = history.length;
    useApp.getState().openPanel({ kind: 'place', point: cabo, name: 'Cabo' });
    const opened = history.length;
    expect(opened).toBe(before + 1);
    useApp.getState().setTime(utcMs(Date.parse('2026-12-27T18:00Z')), false);
    expect(history.length).toBe(opened);
  });
});
