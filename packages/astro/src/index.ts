import {
  type AstroApi,
  type CivilDate,
  type LatLon,
  type LightPhase,
  type UtcMs,
  DAY,
  HOUR,
  civilDayBounds,
  utcMs,
} from '@marea/shared';
import { getMoonIllumination, getMoonTimes, getPosition, getTimes } from 'suncalc';

/** Below this sun altitude it is night, above the other it is full day; between them, dawn or dusk. */
export const NIGHT_BELOW_DEG = -12;
export const DAY_ABOVE_DEG = 8;

/** Altitude includes refraction, so the sun's centre is about -0.35 at the published sunrise and sunset. */
export const sunAt: AstroApi['sunAt'] = (point, t) => {
  const now = getPosition(new Date(t), point.lat, point.lon);
  // North-based azimuth: the sun climbs while it is in the eastern half. True for all of Europe.
  return { altitudeDeg: now.altitude, rising: now.azimuth < 180 };
};

export const moonPhaseAt: AstroApi['moonPhaseAt'] = (t) => getMoonIllumination(new Date(t)).phase;

/** Share of the disc that is lit, from the phase: 0 new, 1 full. */
export const moonIllumination = (phase: number): number => (1 - Math.cos(2 * Math.PI * phase)) / 2;

export const lightPhase: AstroApi['lightPhase'] = (altitudeDeg, rising): LightPhase =>
  altitudeDeg < NIGHT_BELOW_DEG ? 'night' : altitudeDeg > DAY_ABOVE_DEG ? 'day' : rising ? 'dawn' : 'dusk';

/** The first of the moments that falls inside the civil day. A day without a moonrise is normal. */
function inside(moments: readonly (Date | null | undefined)[], start: UtcMs, end: UtcMs): UtcMs | null {
  const found = moments
    .flatMap((d) => (d ? [Math.round(d.getTime())] : []))
    .filter((t) => t >= start && t < end)
    .sort((a, b) => a - b)[0];
  return found === undefined ? null : utcMs(found);
}

/** Only the sun, for screens that need many days at once: the moon costs several times more. */
export function sunDay(point: LatLon, date: CivilDate): { sunrise: UtcMs | null; sunset: UtcMs | null } {
  const { start, end } = civilDayBounds(date);
  const sun = [-1, 0, 1].map((d) => getTimes(new Date(start + 12 * HOUR + d * DAY), point.lat, point.lon));
  return {
    sunrise: inside(sun.map((s) => s.sunrise), start, end), // prettier-ignore
    sunset: inside(sun.map((s) => s.sunset), start, end), // prettier-ignore
  };
}

/** Dawn and dusk are civil twilight (6 degrees). The day is the one on a clock in Spain. */
export const sunMoonDay: AstroApi['sunMoonDay'] = (point: LatLon, date) => {
  const { start, end } = civilDayBounds(date);
  const noon = start + 12 * HOUR;
  const around = [-1, 0, 1].map((d) => new Date(noon + d * DAY));
  const sun = around.map((d) => getTimes(d, point.lat, point.lon));
  const moon = around.map((d) => getMoonTimes(d, point.lat, point.lon));
  const lit = getMoonIllumination(new Date(noon));
  const pick = (get: (s: (typeof sun)[number]) => Date | null) => inside(sun.map(get), start, end);
  return {
    date,
    dawn: pick((s) => s.dawn),
    sunrise: pick((s) => s.sunrise),
    sunset: pick((s) => s.sunset),
    dusk: pick((s) => s.dusk),
    moonrise: inside(moon.map((m) => m.rise), start, end), // prettier-ignore
    moonset: inside(moon.map((m) => m.set), start, end), // prettier-ignore
    moonIllumination: lit.fraction,
    moonPhase: lit.phase,
  };
};
