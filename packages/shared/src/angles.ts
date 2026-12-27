import { type DirectionFrom, type DirectionTowards, type MetresPerSecond, metresPerSecond } from './units.ts';

export const normaliseDegrees = (deg: number): number => {
  if (!Number.isFinite(deg)) throw new RangeError(`Direction must be finite, got ${deg}`);
  return (((deg % 360) + 360) % 360) + 0; // + 0 turns -0 into 0
};
export const directionFrom = (deg: number) => normaliseDegrees(deg) as DirectionFrom;
export const directionTowards = (deg: number) => normaliseDegrees(deg) as DirectionTowards;
export const fromToTowards = (d: DirectionFrom): DirectionTowards => directionTowards(d + 180);
export const towardsToFrom = (d: DirectionTowards): DirectionFrom => directionFrom(d + 180);

/** Smallest signed turn from a to b, in (-180, 180]. */
export function angleDifference(a: number, b: number): number {
  const d = normaliseDegrees(b - a);
  return d > 180 ? d - 360 : d;
}

/** Motion vector, metres per second: u east, v north. Interpolate directions only through vectors. */
export interface Vector {
  readonly u: number;
  readonly v: number;
}

const RAD = Math.PI / 180;

export function vectorTowards(speed: number, towards: DirectionTowards): Vector {
  return { u: speed * Math.sin(towards * RAD), v: speed * Math.cos(towards * RAD) };
}
/** Air motion of a wind that blows FROM the given direction. */
export const windVector = (speed: number, from: DirectionFrom): Vector =>
  vectorTowards(speed, fromToTowards(from));

export function vectorDirection({ u, v }: Vector): DirectionTowards | null {
  return Math.hypot(u, v) < 1e-9 ? null : directionTowards(Math.atan2(u, v) / RAD);
}
export const vectorSpeed = ({ u, v }: Vector): MetresPerSecond => metresPerSecond(Math.hypot(u, v));

/** Sixteen compass points; the interface translates `compass.<point>`. */
export const COMPASS_POINTS = [
  'n', 'nne', 'ne', 'ene', 'e', 'ese', 'se', 'sse', 's', 'ssw', 'sw', 'wsw', 'w', 'wnw', 'nw', 'nnw',
] as const; // prettier-ignore
export type CompassPoint = (typeof COMPASS_POINTS)[number];
export const compassPoint = (deg: DirectionFrom | DirectionTowards): CompassPoint =>
  COMPASS_POINTS[Math.round(deg / 22.5) % 16]!;

export type ShoreRelation = 'onshore' | 'cross' | 'offshore';
/**
 * -1 = straight from land to sea, +1 = straight from sea to land.
 * `toShore` is the bearing from the water point to the nearest land.
 */
export const onshoreRatio = (wind: DirectionFrom, toShore: DirectionTowards): number =>
  Math.cos(angleDifference(fromToTowards(wind), toShore) * RAD);

/** Within 45 degrees of the shore normal is onshore or offshore; the rest is cross-shore. */
export function shoreRelation(wind: DirectionFrom, toShore: DirectionTowards): ShoreRelation {
  const r = onshoreRatio(wind, toShore);
  return r >= Math.SQRT1_2 ? 'onshore' : r <= -Math.SQRT1_2 ? 'offshore' : 'cross';
}
