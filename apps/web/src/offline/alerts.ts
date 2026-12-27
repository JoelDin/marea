import { type Favourite, type FishingWindow, type UtcMs, HOUR, isCurrent } from '@marea/shared';
import { type PointForecast } from '../contracts.ts';

/** Within the app's limits. `unknown` is not: a sea nobody could check is never announced. */
const withinLimits = (level: string): boolean => level === 'ok' || level === 'caution';

/**
 * The first window that deserves an alert, or null. The gate of the scoring engine has already been applied to
 * windows; it is checked again hour by hour, because an alert is the one text that calls the user to the sea.
 */
export function alertFor(favourite: Favourite, forecast: PointForecast, now: UtcMs): FishingWindow | null {
  const { alertFrom } = favourite;
  if (alertFrom === null || !isCurrent(forecast, now) || forecast.windows.kind !== 'windows') return null;
  const allowed = (w: FishingWindow): boolean => {
    if (!withinLimits(w.safety.level)) return false;
    for (let t: number = w.start; t < w.end; t += HOUR) {
      if (t + HOUR <= now) continue;
      const verdict = forecast.hours
        .find((h) => h.t === t)
        ?.verdicts.find((v) => v.result.species === w.species);
      if (!verdict?.recommendation.allowed || !withinLimits(verdict.recommendation.safety.level))
        return false;
    }
    return true;
  };
  return (
    forecast.windows.windows
      .filter((w) => w.end > now && w.score >= alertFrom && allowed(w))
      .sort((a, b) => a.start - b.start)[0] ?? null
  );
}
/** One alert per place and window, however many times the app is opened. */
export const alertId = (f: Favourite, w: FishingWindow): string => `${f.id}|${w.start}`;
