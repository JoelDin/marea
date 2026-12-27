import { HOUR, addHours, parseInstant } from '@marea/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { useApp } from './store.ts';

const now = parseInstant('2026-12-27T10:20Z');
const initial = useApp.getState();

describe('app store', () => {
  beforeEach(() => {
    useApp.setState(initial, true);
    useApp.getState().setMeta({ version: 't', mode: 'mock', now, fixedNow: now, budgetExhausted: false });
  });

  it('uses the frozen clock of demo and mock modes', () => {
    useApp.getState().tick(addHours(now, 500));
    expect(useApp.getState().now).toBe(now);
    expect(useApp.getState().time).toBe(parseInstant('2026-12-27T10:00Z'));
  });

  it('never shows a time outside the 168 hours', () => {
    useApp.getState().setTime(addHours(now, 400), true);
    expect(useApp.getState().time).toBe(parseInstant('2026-12-27T10:00Z') + 167 * HOUR);
    useApp.getState().setTime(addHours(now, -5), false);
    expect(useApp.getState().time).toBe(parseInstant('2026-12-27T10:00Z'));
  });

  it('opens a panel over the map from any view', () => {
    useApp.getState().navigate('log');
    useApp.getState().openPanel({ kind: 'ranking', period: 'week' });
    expect(useApp.getState().view).toBe('map');
  });
});
