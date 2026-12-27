import { type MapLayer } from '@marea/shared';

/** One colour layer, one movement layer and any lines at the same time. DESIGN.md, section 4.2. */
export const COLOUR_LAYERS = ['score', 'temperature', 'seabed', 'photo'] as const;
export const MOVEMENT_LAYERS = ['currents', 'waves', 'wind'] as const;
export const LINE_LAYERS = ['depth', 'zones'] as const;

export type ColourLayer = (typeof COLOUR_LAYERS)[number];
export type MovementLayer = (typeof MOVEMENT_LAYERS)[number];

/** Puts `chosen` in the place of any other layer of its group; null empties the group. */
export const chooseLayer = (
  layers: readonly MapLayer[],
  group: readonly MapLayer[],
  chosen: MapLayer | null,
): MapLayer[] => [...layers.filter((l) => !group.includes(l)), ...(chosen ? [chosen] : [])];

export const toggleLayer = (layers: readonly MapLayer[], layer: MapLayer, on: boolean): MapLayer[] =>
  on ? [...layers.filter((l) => l !== layer), layer] : layers.filter((l) => l !== layer);
