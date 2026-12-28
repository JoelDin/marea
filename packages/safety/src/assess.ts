import { safetyConfig } from '@marea/config';
import {
  HOUR,
  SAFETY_CAUSES,
  SAFETY_LEVELS,
  type LatLon,
  type OfficialWarning,
  type Quantity,
  type SafetyApi,
  type SafetyCause,
  type SafetyConfig,
  type SafetyInput,
  type SafetyReason,
  type UtcMs,
  msg,
  worstSafety,
} from '@marea/shared';

type Hour = SafetyInput['hours'][number];
const rank = (r: SafetyReason): number => SAFETY_LEVELS.indexOf(r.level);
const worstFirst = (a: SafetyReason, b: SafetyReason): number =>
  rank(b) - rank(a) || SAFETY_CAUSES.indexOf(a.cause) - SAFETY_CAUSES.indexOf(b.cause);

/** Limits for a mode; unknown exposure takes the strict shore ones. */
export const limitsFor = (config: SafetyConfig, mode: SafetyInput['mode'], exposure: number | null) =>
  mode === 'boat'
    ? config.boat
    : exposure === null || exposure > config.exposedAbove
      ? config.shoreExposed
      : config.shore;

/** With its unit, so that the text follows the settings. Wave power and storm energy are plain numbers. */
const shown = (cause: SafetyCause, value: number): Quantity =>
  cause === 'waveHeight' || cause === 'shelteredWaves' || cause === 'wavesTooFarAhead'
    ? { kind: 'height', value }
    : cause === 'wind' || cause === 'gust'
      ? { kind: 'speed', value }
      : cause === 'visibility'
        ? { kind: 'distance', value: value / 1000 }
        : { kind: 'number', value: Math.round(value) };

/**
 * Reasons of one hour. A missing value that could mean danger gives `unknown`, never `caution`: caution may be
 * recommended, so hiding a thunderstorm code would otherwise turn "danger" into "allowed".
 */
function judgeHour(h: Hour, input: SafetyInput, config: SafetyConfig): SafetyReason[] {
  const out: SafetyReason[] = [];
  const limits = limitsFor(config, input.mode, input.exposure);
  const missing = (cause: SafetyCause, level: 'unknown' | 'caution' = 'unknown') =>
    out.push({ cause, level, message: msg(`safety.cause.${cause}`), decidedBy: null });
  const number = (cause: SafetyCause, level: SafetyReason['level'], value: number, limit: number) =>
    out.push({
      cause,
      level,
      // A caution starts at a lower figure than our limit: calling both "limit" would say that 1.6 m is over it.
      message: msg(`safety.${level === 'caution' ? 'care' : 'cause'}.${cause}`, {
        value: shown(cause, value),
        limit: shown(cause, limit),
      }),
      decidedBy: { value, limit, t: h.t, cell: input.cell },
    });
  const above = (cause: SafetyCause, value: number, l: { caution: number; danger: number }) => {
    if (value >= l.danger) number(cause, 'danger', value, l.danger);
    else if (value >= l.caution) number(cause, 'caution', value, l.caution);
  };

  const { waveHeightM, wavePeriodS, windMs, gustMs, visibilityM, weatherCode, capeJkg, precipitationMm } = h;
  // Behind a breakwater the wave of the open sea is no measure of the water: over the limit it means "unknown",
  // which blocks the recommendation as danger does, without claiming what nobody knows.
  const sheltered =
    input.mode === 'shore' && input.exposure !== null && input.exposure <= config.shelteredUpTo;
  if (waveHeightM === null) missing('missingWaves');
  else if (
    sheltered &&
    (waveHeightM >= limits.waveHeightM.danger ||
      (wavePeriodS !== null && 0.49 * waveHeightM ** 2 * wavePeriodS >= limits.wavePowerKwM.danger))
  )
    number('shelteredWaves', 'unknown', waveHeightM, limits.waveHeightM.danger);
  else {
    const share = Math.min(
      1,
      ...config.farAhead.filter((x) => input.leadHours >= x.afterHours).map((x) => x.share),
    );
    const power = wavePeriodS === null ? 0 : 0.49 * waveHeightM ** 2 * wavePeriodS;
    const under = waveHeightM < limits.waveHeightM.danger && power < limits.wavePowerKwM.danger;
    if (
      under &&
      (waveHeightM >= share * limits.waveHeightM.danger || power >= share * limits.wavePowerKwM.danger)
    )
      number('wavesTooFarAhead', 'unknown', waveHeightM, limits.waveHeightM.danger);
    above('waveHeight', waveHeightM, limits.waveHeightM);
    if (wavePeriodS === null) missing('missingPeriod');
    else above('wavePower', 0.49 * waveHeightM ** 2 * wavePeriodS, limits.wavePowerKwM);
  }
  if (windMs === null) missing('missingWind');
  else above('wind', windMs, limits.windMs);
  if (gustMs === null) missing('missingGust');
  else above('gust', gustMs, limits.gustMs);
  if (visibilityM !== null) {
    const l = limits.visibilityM;
    if (visibilityM < l.danger) number('visibility', 'danger', visibilityM, l.danger);
    else if (visibilityM < l.caution) number('visibility', 'caution', visibilityM, l.caution);
  }
  if (weatherCode !== null && config.thunderCodes.includes(weatherCode)) {
    out.push({ cause: 'thunder', level: 'danger', message: msg('safety.cause.thunder'), decidedBy: null });
  }
  if (visibilityM === null || weatherCode === null) missing('missingWeather');
  else if (capeJkg === null || precipitationMm === null) missing('missingWeather', 'caution');
  else if (capeJkg > config.capeCautionJkg && precipitationMm > 0) {
    number('stormEnergy', 'caution', capeJkg, config.capeCautionJkg);
  }
  return out;
}

const HARD_TYPES: readonly OfficialWarning['type'][] = ['coastal', 'wind', 'thunderstorm'];
/** Any coastal, wind or thunderstorm warning is danger; of the other types, yellow is only caution. */
export const warningLevel = (warning: OfficialWarning): 'danger' | 'caution' =>
  HARD_TYPES.includes(warning.type) || warning.level !== 'yellow' ? 'danger' : 'caution';
const warningReason = (warning: OfficialWarning): SafetyReason => ({
  cause: 'officialWarning',
  level: warningLevel(warning),
  message: msg('safety.cause.officialWarning'),
  decidedBy: null,
  warning,
});

/** Keeps each cause once, with its worst reason, and every official warning. */
function tidy(reasons: readonly SafetyReason[]): SafetyReason[] {
  const seen = new Set<string>();
  const byWorst = [...reasons].sort((a, b) => {
    const value = (r: SafetyReason) =>
      (r.cause === 'visibility' ? -1 : 1) * (r.decidedBy?.value ?? Number.NEGATIVE_INFINITY);
    return worstFirst(a, b) || (a.decidedBy && b.decidedBy ? value(b) - value(a) : 0);
  });
  return byWorst.filter((r) => {
    const key = r.warning ? `warning ${r.warning.id}` : r.cause;
    return seen.has(key) ? false : seen.add(key);
  });
}

export const assessSafety: SafetyApi['assessSafety'] = (input) => {
  const config = safetyConfig();
  const reasons = input.warnings.map(warningReason);
  if (input.forecastExpired) {
    reasons.push({
      cause: 'expiredForecast',
      level: 'unknown',
      message: msg('safety.cause.expiredForecast'),
      decidedBy: null,
    });
  }
  if (
    input.dark &&
    input.mode === 'shore' &&
    (input.exposure === null || input.exposure > config.exposedAbove)
  )
    reasons.push({
      cause: 'darkness',
      level: 'caution',
      message: msg('safety.cause.darkness'),
      decidedBy: null,
    });
  for (let d = -config.neighbourHours; d <= config.neighbourHours; d++) {
    const hour = input.hours.find((h) => h.t === input.t + d * HOUR);
    if (hour) reasons.push(...judgeHour(hour, input, config));
    else {
      const cause = d === 0 ? 'missingWaves' : 'missingNeighbour';
      reasons.push({ cause, level: 'unknown', message: msg(`safety.cause.${cause}`), decidedBy: null });
    }
  }
  const tidied = tidy(reasons);
  return {
    t: input.t,
    mode: input.mode,
    level: worstSafety(tidied.map((r) => r.level)),
    reasons: tidied,
    warningsChecked: input.warningsChecked,
  };
};

export const worstOfNodes: SafetyApi['worstOfNodes'] = (results) => {
  const first = results[0];
  if (!first) throw new Error('worstOfNodes needs at least one node');
  const all = results.flatMap((r) => r.reasons);
  // One model point without waves says nothing next to another that has them.
  const outside = all.some((r) => r.cause === 'shelteredWaves');
  const reasons = tidy(outside ? all.filter((r) => r.cause !== 'missingWaves') : all);
  return {
    ...first,
    level: worstSafety(results.map((r) => r.level)),
    reasons,
    warningsChecked: results.every((r) => r.warningsChecked),
  };
};

/** Even-odd rule over all rings, so holes work. */
export function insidePolygon(
  p: LatLon,
  rings: readonly (readonly (readonly [number, number])[])[],
): boolean {
  let inside = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i]!;
      const [xj, yj] = ring[j]!;
      if (yi > p.lat !== yj > p.lat && p.lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  return inside;
}
/**
 * Whether a warning counts for the hour that starts at t: when it covers any part of it or of the hours beside it,
 * as for waves and wind. A good window must not end where a red warning begins.
 */
export const warningCounts = (w: Pick<OfficialWarning, 'onset' | 'expires'>, t: UtcMs): boolean => {
  const beside = safetyConfig().neighbourHours * HOUR;
  return w.onset < t + HOUR + beside && t - beside < w.expires;
};
export const warningsAt: SafetyApi['warningsAt'] = (report, point, t) => {
  const list = report.status === 'available' ? report.warnings : (report.lastKnown?.warnings ?? []);
  return list.filter((w) => warningCounts(w, t) && (w.polygon === null || insidePolygon(point, w.polygon)));
};
