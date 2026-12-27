import { type LatLon, type SafetyLevel, type UtcMs } from '@marea/shared';
import { create } from 'zustand';

/** What the map knows and its panels show. Changes at rest or once per hour, never per animation frame. */
export interface MapState {
  readonly status: 'starting' | 'ready' | 'unavailable';
  /** The base map does not answer: the chart is drawn from our own coast and depth. */
  readonly ownBase: boolean;
  readonly zoom: number;
  readonly centre: LatLon;
  /** Metres on the ground of one CSS pixel. */
  readonly metresPerPixel: number;
  /** Hour of the frame on screen, when it is not the one asked for; null while they agree. */
  readonly shownHour: UtcMs | null;
  /** The index is on, and nothing of this view has been drawn yet. */
  readonly drawing: boolean;
  /** The index of this view could not be computed. */
  readonly scoreFailed: boolean;
  /** A temperature, current, wave or wind layer is on: `failed` when its data did not arrive. */
  readonly model: 'off' | 'loading' | 'ready' | 'failed';
  /** Part of the view is an inner ría or a harbour, and a model layer is on. */
  readonly enclosed: boolean;
  /** Worst safety seen in the hour on screen, for the legend. */
  readonly worst: SafetyLevel;
  readonly anyLowConfidence: boolean;
  /** Raised when frames arrive: the spot marks read their index again. */
  readonly frames: number;
}
export const useMap = create<MapState>()(() => ({
  status: 'starting',
  ownBase: false,
  zoom: 9.5,
  centre: { lat: 43.73, lon: -7.48 },
  metresPerPixel: 100,
  shownHour: null,
  drawing: false,
  scoreFailed: false,
  model: 'off',
  enclosed: false,
  worst: 'ok',
  anyLowConfidence: false,
  frames: 0,
}));
/** Writes only what changed, so that a panel is not drawn again for nothing. */
export function patchMap(patch: Partial<MapState>): void {
  const now = useMap.getState();
  if (Object.entries(patch).some(([k, v]) => now[k as keyof MapState] !== v)) useMap.setState(patch);
}
