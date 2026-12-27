import { useSyncExternalStore } from 'react';

/**
 * `phone` under 700 px, `tablet` to 1099, `desktop` from there. `landscape` is a phone on its side (under 500 px
 * high): the sheet becomes a panel at the right, as on a desktop.
 */
export type Layout = 'phone' | 'tablet' | 'desktop' | 'landscape';

const QUERIES = {
  desktop: '(min-width: 1100px) and (min-height: 500px)',
  landscape: '(min-width: 560px) and (max-height: 499.98px)',
  tablet: '(min-width: 700px)',
} as const;
const media = (query: string): MediaQueryList | null =>
  typeof matchMedia === 'function' ? matchMedia(query) : null;

function current(): Layout {
  for (const name of ['landscape', 'desktop', 'tablet'] as const)
    if (media(QUERIES[name])?.matches) return name;
  return 'phone';
}
function subscribe(listener: () => void): () => void {
  const lists = Object.values(QUERIES).map(media);
  for (const l of lists) l?.addEventListener('change', listener);
  return () => {
    for (const l of lists) l?.removeEventListener('change', listener);
  };
}
export const useLayout = (): Layout => useSyncExternalStore(subscribe, current);
/** The detail is a panel beside the map, not a sheet over it. */
export const hasSidePanel = (layout: Layout): boolean => layout === 'desktop' || layout === 'landscape';
