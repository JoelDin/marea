import { type Settings } from '@marea/shared';

const prefersDark = (): MediaQueryList | null =>
  typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

/** What `data-theme` must be. "Según el sistema" means light or dark, never the red night screen. */
export const themeOf = (theme: Settings['theme'], dark: boolean): 'light' | 'dark' | 'night' =>
  theme === 'system' ? (dark ? 'dark' : 'light') : theme;

/**
 * Puts theme, motion and language on `<html>`. `public/theme.js` does the first one before the first paint; this
 * keeps them right afterwards. The map listens to changes of `data-theme`.
 */
export function applyLook(settings: Pick<Settings, 'theme' | 'reducedMotion' | 'locale'>): void {
  const root = document.documentElement;
  const theme = themeOf(settings.theme, prefersDark()?.matches ?? false);
  if (root.dataset['theme'] !== theme) root.dataset['theme'] = theme;
  if (settings.reducedMotion === 'on') root.dataset['motion'] = 'reduce';
  else delete root.dataset['motion'];
  if (root.lang !== settings.locale) root.lang = settings.locale;
  // The bar of the browser or of the installed app takes the colour of the plate.
  const face = getComputedStyle(root).getPropertyValue('--c-face').trim();
  const meta = document.querySelector('meta[name="theme-color"]');
  if (face && meta?.getAttribute('content') !== face) meta?.setAttribute('content', face);
}
export function onSystemTheme(listener: () => void): () => void {
  const media = prefersDark();
  media?.addEventListener('change', listener);
  return () => media?.removeEventListener('change', listener);
}
