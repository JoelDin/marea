import { useSyncExternalStore } from 'react';

const root = () => document.documentElement;
const media = (q: string) => (typeof matchMedia === 'function' ? matchMedia(q) : null);
/** The setting of the app or that of the device, whichever asks for less movement. */
export const prefersReducedMotion = (): boolean =>
  root().dataset['motion'] === 'reduce' || (media('(prefers-reduced-motion: reduce)')?.matches ?? false);

const watchRoot = (listener: () => void): (() => void) => {
  const o = new MutationObserver(listener);
  o.observe(root(), { attributes: true, attributeFilter: ['data-theme', 'data-motion'] });
  const m = media('(prefers-reduced-motion: reduce)');
  m?.addEventListener('change', listener);
  return () => {
    o.disconnect();
    m?.removeEventListener('change', listener);
  };
};
/** The theme on the page: 'light', 'dark' or 'night'. */
export const useTheme = (): string =>
  useSyncExternalStore(watchRoot, () => root().dataset['theme'] ?? 'light');
export const useReducedMotion = (): boolean => useSyncExternalStore(watchRoot, prefersReducedMotion);
