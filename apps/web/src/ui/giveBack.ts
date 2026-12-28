import { useLayoutEffect, type RefObject } from 'react';
import { usingKeyboard } from './modality.ts';

/** Long enough for the map to choose its marks again. */
const SETTLE_MS = 350;
const focusable = (el: Element | null): el is HTMLElement =>
  el instanceof HTMLElement && el.isConnected && el !== document.body && !el.closest('[inert]');

/**
 * Gives the keyboard focus back to `from`, or to what stands for it now. The control may have gone: the marks of the
 * map are made again when it moves, and the button of a menu goes with the menu. Does nothing if the focus is
 * already somewhere.
 */
export function giveBack(from: Element | null, otherwise: string): void {
  if (!usingKeyboard()) return;
  const { lat, lon } = from instanceof HTMLElement ? from.dataset : {};
  const now = () => {
    if (document.activeElement && document.activeElement !== document.body) return;
    const same = lat && lon ? document.querySelector(`button[data-lat="${lat}"][data-lon="${lon}"]`) : null;
    [from, same, document.querySelector(otherwise)].find(focusable)?.focus();
  };
  setTimeout(now, 0);
  setTimeout(now, SETTLE_MS);
}

/** For the screens over the map: the focus goes to their title, and on leaving to the menu they came from. */
export function useScreenFocus(heading: RefObject<HTMLElement | null>): void {
  useLayoutEffect(() => {
    const before = document.activeElement;
    if (usingKeyboard()) heading.current?.focus();
    return () => giveBack(before, '[data-icon="more"]');
  }, [heading]);
}
