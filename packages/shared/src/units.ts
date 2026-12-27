/**
 * Branded numbers for quantities that are easy to confuse. A plain number is not assignable to a brand:
 * go through the constructor, which rejects NaN and infinities. Arithmetic returns a plain number, so the
 * result must be branded again on purpose.
 */
declare const brand: unique symbol;
export type Brand<T, B extends string> = T & { readonly [brand]: B };

/** Milliseconds since 1970-01-01T00:00Z. The only way an instant travels through the app. */
export type UtcMs = Brand<number, 'UtcMs'>;
/** Metres of water below Lowest Astronomical Tide, positive down. EMODnet elevation -23.4 is 23.4 here. */
export type DepthBelowLat = Brand<number, 'DepthBelowLat'>;
/** Metres of water below mean sea level, positive down (GEBCO). Never mix with DepthBelowLat. */
export type DepthBelowMsl = Brand<number, 'DepthBelowMsl'>;
/** Water level in metres above LAT / hydrographic zero, positive up (tide tables). */
export type LevelAboveLat = Brand<number, 'LevelAboveLat'>;
/** Water level in metres above LOCAL mean sea level, positive up. */
export type LevelAboveMsl = Brand<number, 'LevelAboveMsl'>;
/** Raw Open-Meteo `sea_level_height_msl`. It is NOT local mean sea level: subtract its 30-day mean. */
export type ModelSeaLevel = Brand<number, 'ModelSeaLevel'>;
/** Actual water column now, metres. */
export type WaterDepth = Brand<number, 'WaterDepth'>;
/** Degrees clockwise from north that something comes FROM: wind and waves. */
export type DirectionFrom = Brand<number, 'DirectionFrom'>;
/** Degrees clockwise from north that something goes TOWARDS: currents, and the bearing to the shore. */
export type DirectionTowards = Brand<number, 'DirectionTowards'>;
export type MetresPerSecond = Brand<number, 'MetresPerSecond'>;
export type Celsius = Brand<number, 'Celsius'>;
/** 0 to 1. */
export type Unit01 = Brand<number, 'Unit01'>;

function finite(value: number, what: string): number {
  if (!Number.isFinite(value)) throw new RangeError(`${what} must be a finite number, got ${value}`);
  return value;
}

export const utcMs = (v: number): UtcMs => {
  if (!Number.isSafeInteger(v)) throw new RangeError(`UtcMs must be a whole number, got ${v}`);
  return v as UtcMs;
};
export const depthBelowLat = (v: number) => finite(v, 'DepthBelowLat') as DepthBelowLat;
export const depthBelowMsl = (v: number) => finite(v, 'DepthBelowMsl') as DepthBelowMsl;
export const levelAboveLat = (v: number) => finite(v, 'LevelAboveLat') as LevelAboveLat;
export const levelAboveMsl = (v: number) => finite(v, 'LevelAboveMsl') as LevelAboveMsl;
export const modelSeaLevel = (v: number) => finite(v, 'ModelSeaLevel') as ModelSeaLevel;
export const waterDepth = (v: number) => finite(v, 'WaterDepth') as WaterDepth;
export const metresPerSecond = (v: number) => finite(v, 'MetresPerSecond') as MetresPerSecond;
export const celsius = (v: number) => finite(v, 'Celsius') as Celsius;

export const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));
export const unit01 = (v: number) => clamp(finite(v, 'Unit01'), 0, 1) as Unit01;

/** 0 at or below `from`, 1 at or above `to`, linear between. Works with from > to for a falling ramp. */
export function ramp(v: number, from: number, to: number): Unit01 {
  if (from === to) return unit01(v >= to ? 1 : 0);
  return unit01((v - from) / (to - from));
}

export const KNOTS_PER_MS = 1.943844;
export const KMH_PER_MS = 3.6;
export const msToKnots = (v: MetresPerSecond): number => v * KNOTS_PER_MS;
export const msToKmh = (v: MetresPerSecond): number => v * KMH_PER_MS;
export const kmhToMs = (v: number): MetresPerSecond => metresPerSecond(v / KMH_PER_MS);
