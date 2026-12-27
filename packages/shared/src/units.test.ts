import { describe, expect, it } from 'vitest';
import {
  angleDifference,
  compassPoint,
  directionFrom,
  directionTowards,
  fromToTowards,
  onshoreRatio,
  shoreRelation,
  vectorDirection,
  windVector,
} from './angles.ts';
import { depthFromLatElevation, depthMslToLat, depthNow, mslToLat, removeModelMean } from './datum.ts';
import {
  celsius,
  depthBelowMsl,
  kmhToMs,
  levelAboveLat,
  metresPerSecond,
  modelSeaLevel,
  msToKnots,
  ramp,
  utcMs,
} from './units.ts';

describe('units', () => {
  it('rejects values that are not numbers', () => {
    expect(() => celsius(Number.NaN)).toThrow(RangeError);
    expect(() => metresPerSecond(Infinity)).toThrow(RangeError);
    expect(() => utcMs(1.5)).toThrow(RangeError);
  });
  it('converts speeds', () => {
    expect(kmhToMs(36)).toBeCloseTo(10);
    expect(msToKnots(metresPerSecond(10))).toBeCloseTo(19.44, 2);
  });
  it('ramps both ways', () => {
    expect(ramp(5, 0, 10)).toBe(0.5);
    expect(ramp(2, 10, 0)).toBe(0.8);
    expect(ramp(99, 0, 10)).toBe(1);
  });
});

describe('directions', () => {
  it('turns "from" into "towards"', () => {
    expect(fromToTowards(directionFrom(300))).toBe(120);
    expect(fromToTowards(directionFrom(0))).toBe(180);
    expect(directionFrom(-0)).toBe(0);
    expect(directionFrom(720)).toBe(0);
  });
  it('measures the short way round', () => {
    expect(angleDifference(350, 10)).toBe(20);
    expect(angleDifference(10, 350)).toBe(-20);
    expect(angleDifference(0, 180)).toBe(180);
  });
  it('names compass points', () => {
    expect(compassPoint(directionFrom(296))).toBe('wnw');
    expect(compassPoint(directionFrom(355))).toBe('n');
  });
  it('a north wind blows south and is onshore on a north-facing coast', () => {
    const north = directionFrom(0);
    expect(vectorDirection(windVector(8, north))).toBeCloseTo(180);
    const landIsSouth = directionTowards(180);
    expect(shoreRelation(north, landIsSouth)).toBe('onshore');
    expect(shoreRelation(directionFrom(180), landIsSouth)).toBe('offshore');
    expect(shoreRelation(directionFrom(270), landIsSouth)).toBe('cross');
    expect(onshoreRatio(north, landIsSouth)).toBeCloseTo(1);
  });
  it('has no direction without movement', () => {
    expect(vectorDirection({ u: 0, v: 0 })).toBeNull();
  });
});

describe('vertical datums', () => {
  it('reads EMODnet elevation as depth below LAT', () => {
    expect(depthFromLatElevation(-23.4)).toBe(23.4);
    expect(depthFromLatElevation(42.2)).toBe(-42.2);
  });
  it('adds the tide table height directly', () => {
    expect(depthNow(depthFromLatElevation(-10), levelAboveLat(4.3))).toBeCloseTo(14.3);
    expect(depthNow(depthFromLatElevation(2), levelAboveLat(0.6))).toBeLessThan(0);
  });
  it('removes the model mean before adding the offset', () => {
    // The A Coruña model mean is about -0.42 m; skipping this step makes depth 0.4 m wrong.
    const level = mslToLat(removeModelMean(modelSeaLevel(0.58), modelSeaLevel(-0.42)), 2.23);
    expect(level).toBeCloseTo(3.23);
  });
  it('converts GEBCO depth, which starts at mean sea level', () => {
    expect(depthMslToLat(depthBelowMsl(10), 2.3)).toBeCloseTo(7.7);
  });
});
