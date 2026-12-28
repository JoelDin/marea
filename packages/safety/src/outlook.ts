import { safetyConfig } from '@marea/config';
import {
  HOUR,
  SAFETY_CAUSES,
  SAFETY_LEVELS,
  type SafetyApi,
  type SafetyCause,
  type SafetyLevel,
  type SafetyOutlook,
  utcMs,
} from '@marea/shared';
import { limitsFor } from './assess.ts';

/** Change of wave height over this many hours that counts as rising or falling. */
const TREND_HOURS = 48;
const TREND_M = 0.3;
/** A peak this far over the start means the worst is still to come, even if the sea ends lower. */
const PEAK_M = 0.5;

type Hours = Parameters<SafetyApi['safetyOutlook']>[0];

/** Mean of up to three hours at each end, so one odd hour does not decide. */
function trendOf(hours: Hours): SafetyOutlook['trend'] {
  const span = hours.slice(0, TREND_HOURS + 1);
  if (span.length < TREND_HOURS) return 'unknown';
  const mean = (part: Hours) => {
    const known = part.flatMap((h) => (h.waveHeightM === null ? [] : [h.waveHeightM]));
    return known.length ? known.reduce((a, b) => a + b, 0) / known.length : null;
  };
  const first = mean(span.slice(0, 3));
  const last = mean(span.slice(-3));
  if (first === null || last === null) return 'unknown';
  const peak = Math.max(...span.map((h) => h.waveHeightM ?? 0));
  if (peak - first > PEAK_M) return 'rising';
  return last - first > TREND_M ? 'rising' : first - last > TREND_M ? 'falling' : 'steady';
}

/** Cause that heads the list in most dangerous hours, or in most of those not known when they are more. */
function mainCauseOf(hours: Hours): SafetyCause | null {
  const count = (l: SafetyLevel) => hours.filter((h) => h.safety.level === l).length;
  const order =
    count('unknown') > count('danger') ? (['unknown', 'danger'] as const) : (['danger', 'unknown'] as const);
  for (const level of order) {
    const causes = new Map<SafetyCause, number>();
    for (const { safety } of hours) {
      const cause = safety.level === level ? safety.reasons.find((r) => r.level === level)?.cause : undefined;
      if (cause) causes.set(cause, (causes.get(cause) ?? 0) + 1);
    }
    const best = [...causes].sort(
      (a, b) => b[1] - a[1] || SAFETY_CAUSES.indexOf(a[0]) - SAFETY_CAUSES.indexOf(b[0]),
    )[0];
    if (best) return best[0];
  }
  return null;
}

export const safetyOutlook: SafetyApi['safetyOutlook'] = (hours, exposure) => {
  const [first, last] = [hours[0], hours.at(-1)];
  if (!first || !last) throw new Error('safetyOutlook needs at least one hour');
  const { mode } = first.safety;
  const perLevel = Object.fromEntries(SAFETY_LEVELS.map((l) => [l, 0])) as Record<SafetyLevel, number>;
  let worst: SafetyOutlook['worst'] = null;
  let calmest: SafetyOutlook['calmest'] = null;
  let firstUsable: SafetyOutlook['firstUsable'] = null;
  for (const { safety, waveHeightM } of hours) {
    perLevel[safety.level]++;
    if (safety.level === 'ok' || safety.level === 'caution') firstUsable ??= safety.t;
    if (waveHeightM === null) continue;
    if (!worst || waveHeightM > worst.waveHeightM) worst = { t: safety.t, waveHeightM };
    if (!calmest || waveHeightM < calmest.waveHeightM) {
      calmest = { t: safety.t, waveHeightM, level: safety.level };
    }
  }
  return {
    mode,
    from: first.safety.t,
    to: utcMs(last.safety.t + HOUR),
    hours: perLevel,
    mainCause: mainCauseOf(hours),
    exposure,
    worst,
    calmest,
    firstUsable,
    trend: trendOf(hours),
    waveLimitM: limitsFor(safetyConfig(), mode, exposure).waveHeightM.danger,
  };
};
