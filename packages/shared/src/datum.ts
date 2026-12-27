import {
  type DepthBelowLat,
  type DepthBelowMsl,
  type LevelAboveLat,
  type LevelAboveMsl,
  type ModelSeaLevel,
  type WaterDepth,
  depthBelowLat,
  levelAboveLat,
  levelAboveMsl,
  waterDepth,
} from './units.ts';

/** EMODnet publishes elevation relative to LAT, negative under water. */
export const depthFromLatElevation = (elevation: number): DepthBelowLat => depthBelowLat(-elevation);

/** Model level at one hour, relative to the 30-day mean of the same model cell. */
export const removeModelMean = (level: ModelSeaLevel, mean30d: ModelSeaLevel): LevelAboveMsl =>
  levelAboveMsl(level - mean30d);

/** `mslAboveLat` is the port's Z0 or the EMODnet offset block, about 2.0 to 2.4 m in Galicia. */
export const mslToLat = (level: LevelAboveMsl, mslAboveLat: number): LevelAboveLat =>
  levelAboveLat(level + mslAboveLat);

export const depthMslToLat = (depth: DepthBelowMsl, mslAboveLat: number): DepthBelowLat =>
  depthBelowLat(depth - mslAboveLat);

/** Water column now. Zero or negative means the ground is dry at this moment. */
export const depthNow = (depth: DepthBelowLat, level: LevelAboveLat): WaterDepth => waterDepth(depth + level);
