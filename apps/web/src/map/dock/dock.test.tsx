import { DEFAULT_SETTINGS, HOUR, MINUTE, addHours, parseInstant } from '@marea/shared';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { useApp } from '../../app/store.ts';
import { Dock } from './Dock.tsx';
import { useFollowNow, useHand } from './hand.ts';

const now = parseInstant('2026-12-27T10:20:00Z');
beforeEach(() => {
  document.documentElement.dataset['motion'] = 'reduce';
  useHand.setState({ point: null, series: null, forecast: null, loading: false });
  useApp.setState({ now, time: now, scrubbing: false, linkTime: null, settings: DEFAULT_SETTINGS });
});
afterEach(cleanup);
const open = () => {
  render(<Dock host={document.body} />);
  return screen.getByRole('slider');
};
const time = () => useApp.getState().time;

describe('dock', () => {
  it('moves by 10 minutes, an hour and a day, and stays inside the forecast', () => {
    const slider = open();
    fireEvent.keyDown(slider, { key: 'ArrowRight' });
    expect(time()).toBe(now + 10 * MINUTE);
    fireEvent.keyDown(slider, { key: 'ArrowRight', shiftKey: true });
    expect(time()).toBe(parseInstant('2026-12-27T11:00:00Z'));
    fireEvent.keyDown(slider, { key: 'PageUp' });
    expect(time()).toBe(parseInstant('2026-12-28T11:00:00Z'));
    fireEvent.keyDown(slider, { key: 'End' });
    expect(time()).toBe(parseInstant('2026-12-27T10:00:00Z') + 167 * HOUR);
    fireEvent.keyDown(slider, { key: 'Home' });
    expect(time()).toBe(now);
  });
  it('says the hour in words, in the time of Spain', () => {
    const slider = open();
    expect(slider.getAttribute('aria-valuetext')).toContain('11:20');
    fireEvent.keyDown(slider, { key: 'PageUp' });
    expect(slider.getAttribute('aria-valuetext')).toMatch(/^lunes 28, 11:20/);
  });
  it('goes back to the present with its button, which then becomes a word', () => {
    open();
    expect(screen.queryByRole('button', { name: 'Ahora' })).toBeNull();
    act(() => useApp.getState().setTime(addHours(now, 5), false));
    fireEvent.click(screen.getByRole('button', { name: 'Ahora' }));
    expect(time()).toBe(now);
  });
  it('has a button for each of the seven days', () => {
    open();
    const days = screen.getByRole('group', { name: 'Días' }).querySelectorAll('button');
    expect(days).toHaveLength(7);
    fireEvent.click(days[2]!);
    expect(time()).toBe(parseInstant('2026-12-29T11:00:00Z'));
    expect(days[2]!.getAttribute('aria-pressed')).toBe('true');
  });
});

describe('the present', () => {
  const Follow = () => {
    useFollowNow();
    return null;
  };
  it('carries the hand with it until the user chooses an hour', () => {
    render(<Follow />);
    const later = addHours(now, 1);
    act(() => useApp.getState().tick(later));
    expect(time()).toBe(later);
    act(() => useApp.getState().setTime(addHours(later, 6), false));
    act(() => useApp.getState().tick(addHours(later, 1)));
    expect(time()).toBe(addHours(later, 6));
  });
  it('respects the hour of a shared link', () => {
    const asked = addHours(parseInstant('2026-12-27T10:00:00Z'), 0);
    useApp.setState({ time: asked, linkTime: asked });
    render(<Follow />);
    expect(time()).toBe(asked);
  });
});
