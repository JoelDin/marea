import { type DataSource } from '../style/style.ts';

/** The part of GeoJSON the map uses. Positions are [longitude, latitude]. */
type Position = [number, number];
export interface Feature {
  readonly type: 'Feature';
  readonly geometry:
    | { readonly type: 'Point'; readonly coordinates: Position }
    | { readonly type: 'LineString'; readonly coordinates: Position[] }
    | { readonly type: 'MultiPolygon'; readonly coordinates: Position[][][] };
  readonly properties: Readonly<Record<string, string | number | boolean>>;
}
/** Replaces everything in one of the sources of the style. */
export type SetData = (source: DataSource, features: readonly Feature[]) => void;
