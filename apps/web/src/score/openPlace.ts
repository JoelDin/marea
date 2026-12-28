import { type LatLon, type UtcMs, floorHour } from '@marea/shared';
import { create } from 'zustand';
import { type PointForecast } from '../contracts.ts';
import { type SpotReading } from '../map/engine/spotIndex.ts';

/** The forecast in the open sheet, so that the mark of its spot says the same figure and not that of its map cell. */
export const useOpenPlace = create<{
  readonly point: LatLon | null;
  readonly forecast: PointForecast | null;
  /** The name its sheet shows, for the title of the page. */
  readonly title: string | null;
}>()(() => ({ point: null, forecast: null, title: null }));

export function openReading(forecast: PointForecast, time: UtcMs): SpotReading | null {
  const verdict = forecast.hours.find((h) => h.t === floorHour(time))?.verdicts[0];
  if (verdict?.result.kind !== 'scored') return null;
  const { result, recommendation } = verdict;
  return {
    score: Math.round(result.score),
    confidence: result.confidence.value,
    safety: recommendation.safety.level,
    allowed: recommendation.allowed,
  };
}
