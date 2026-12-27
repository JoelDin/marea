import { type Place, type Spot } from '@marea/shared';
import { type ReactNode } from 'react';

/** What a spot of the shore is, for its drawing and its name. */
export type SpotKind = Extract<Place['kind'], 'port' | 'beach' | 'cape' | 'inlet' | 'island'>;

const KINDS: readonly string[] = ['port', 'beach', 'cape', 'inlet', 'island'] satisfies SpotKind[];
/** The notes of the spot say it first; for the rest, the kind of the named place it was made from. */
export function kindOf({ access }: Pick<Spot, 'access'>, place: Place['kind'] | undefined): SpotKind | null {
  if (access.includes('portRules')) return 'port';
  if (access.includes('beachBathers')) return 'beach';
  if (access.includes('exposedRock')) return 'cape';
  return place !== undefined && KINDS.includes(place) ? (place as SpotKind) : null;
}

/** On a grid of 16 px. Also drawn on the map itself, for the harbours seen from a boat. */
export const ANCHOR =
  'M8 5.4V14M4.8 7.8h6.4M2.2 9.6C2.8 12.6 5 14 8 14s5.2-1.4 5.8-4.4M8 5.2a1.7 1.7 0 1 1 .01 0z';
const DRAWINGS: Readonly<Record<SpotKind, ReactNode>> = {
  port: <path d={ANCHOR} />,
  // A sunshade, a peak, a bay cut into the land and an islet over the water.
  beach: (
    <>
      <path d="M2 8.6a6 6 0 0 1 12 0z" fill="currentColor" />
      <path d="M8 8.6V14" />
    </>
  ),
  cape: <path d="M2 13L6.6 4l2.9 4.6 1.2-1.6L14 13z" fill="currentColor" />,
  inlet: <path d="M2 3h2.6v3.6a3.4 3.4 0 0 0 6.8 0V3H14v10.4H2z" fill="currentColor" />,
  island: (
    <>
      <path d="M3.5 9.5C5 4 11 4 12.5 9.5z" fill="currentColor" />
      <path d="M2 13h12" />
    </>
  ),
};
export function KindDrawing({ kind }: { readonly kind: SpotKind }) {
  return (
    <svg className="map-kind" viewBox="0 0 16 16" aria-hidden="true">
      {DRAWINGS[kind]}
    </svg>
  );
}
