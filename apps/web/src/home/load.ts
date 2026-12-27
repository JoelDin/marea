/** Questions of the first screen and of the lists: asked again when the question, the hour or the signal changes. */
import { retryNow } from '../score/store.ts';
import {
  HOUR,
  type AppError,
  type Freshness,
  type LatLon,
  type Ranking,
  type Result,
  type SafetyResult,
  MINUTE,
  SECOND,
  appError,
  err,
  floorHour,
  isCurrent,
  ok,
} from '@marea/shared';
import { useCallback, useEffect, useState } from 'react';
import { distanceOrigin, scoreQuery } from '../app/selectors.ts';
import { useServices } from '../app/services.ts';
import { useApp } from '../app/store.ts';
import { type AppState, type Loaded, type PointForecast, type ScoreClient } from '../contracts.ts';

export type Period = 'now' | 'week';
export interface Home {
  readonly ranking: Ranking;
  readonly freshness: Freshness;
  /** Whether some spot may be recommended this hour. null = it could not be asked. */
  readonly someNow: boolean | null;
  /** Of the proposed spot, or of the reference place when none is proposed. null = still coming, or failed. */
  readonly forecast: PointForecast | null;
}
export type Asked<T> =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly error: AppError }
  | {
      readonly status: 'ready';
      readonly value: T;
      readonly freshness: Freshness;
      readonly refreshing: boolean;
    };

/** The proposal may wait this long for the sea of its spot; then it is shown without, and says so. */
const SEA_WAIT_MS = 1500;

export const rank = (score: ScoreClient, s: AppState, period: Period, signal: AbortSignal) => {
  const from = distanceOrigin(s);
  return score.rank(
    { query: scoreQuery(s), outlookAt: from.point, from, maxDistanceKm: s.settings.maxDistanceKm, period },
    signal,
  );
};
const askRanking = async (
  score: ScoreClient,
  s: AppState,
  period: Period,
  signal: AbortSignal,
  show: (r: Result<Loaded<Ranking>>) => void,
): Promise<void> => show(await rank(score, s, period, signal));

/** Place whose sea the plate speaks about. */
export const seaPoint = (ranking: Ranking, reference: LatLon): LatLon => {
  const a = ranking.answer;
  const p = a?.kind === 'go' || a?.kind === 'flat' ? a.spot : reference;
  return { lat: p.lat, lon: p.lon };
};

/**
 * The list and the forecast of its spot come from the same engine, but may be read from data of different minutes.
 * If any proposed hour is blocked in the forecast, which is what the map and the sheet of the spot show, nothing
 * is proposed.
 */
export function agreed(ranking: Ranking, forecast: PointForecast): Ranking {
  const a = ranking.answer;
  if (a?.kind !== 'go') return ranking;
  const { start, end } = a.window;
  const blocked = forecast.hours.some(
    (h) =>
      h.t + HOUR > start &&
      h.t < end &&
      h.verdicts.length > 0 &&
      !h.verdicts.some((v) => v.recommendation.allowed),
  );
  if (!blocked) return ranking;
  const ranked = ranking.ranked.filter((r) => r.spot.id !== a.spot.id);
  const answer = { kind: 'nothingSuitable', blocked: ['lowConfidence'], outlook: forecast.outlook } as const;
  return { ...ranking, ranked, answer };
}

async function askHome(
  score: ScoreClient,
  s: AppState,
  _period: Period,
  signal: AbortSignal,
  show: (r: Result<Loaded<Home>>) => void,
): Promise<void> {
  const [week, now] = await Promise.all([rank(score, s, 'week', signal), rank(score, s, 'now', signal)]);
  if (signal.aborted) return;
  if (!week.ok) return show(week);
  const { value: ranking, freshness } = week.value;
  const someNow = now.ok ? now.value.value.ranked.length > 0 : null;
  const put = (forecast: PointForecast | null) => {
    const sure = forecast ? agreed(ranking, forecast) : ranking;
    show(ok({ value: { ranking: sure, freshness, someNow, forecast }, freshness }));
  };
  if (ranking.answer?.kind === 'noSpots') return put(null);
  const timer = setTimeout(() => put(null), SEA_WAIT_MS);
  const point = await score.point(seaPoint(ranking, distanceOrigin(s).point), scoreQuery(s), signal);
  clearTimeout(timer);
  if (!signal.aborted) put(point.ok ? point.value.value : null);
}

type Ask<T> = (
  score: ScoreClient,
  s: AppState,
  period: Period,
  signal: AbortSignal,
  show: (r: Result<Loaded<T>>) => void,
) => Promise<void>;
interface Kept<T> {
  readonly question: string;
  readonly moment: string;
  readonly result: Result<Loaded<T>>;
}
const questionOf = (s: AppState): string => {
  const { species, methods, maxDistanceKm, mode } = s.settings;
  const { lat, lon } = distanceOrigin(s).point;
  return [species, mode ?? 'shore', methods, maxDistanceKm, lat, lon].join();
};

function useAsked<T>(
  ask: Ask<T>,
  period: Period,
  validUntil: (value: T) => Pick<Ranking, 'validUntil'>,
): readonly [Asked<T>, () => void] {
  const { score } = useServices();
  const [attempt, setAttempt] = useState(0);
  const [kept, setKept] = useState<Kept<T> | null>(null);
  const now = useApp((s) => s.now);
  const online = useApp((s) => s.online);
  const question = `${period} ${useApp(questionOf)}`;
  const mine = kept?.question === question && kept.result.ok ? kept.result.value.value : null;
  // An answer that has run out is asked again. If the new one is over from the start, the forecast has expired,
  // and the engine that gave it already knew: it recommends nothing and may be shown.
  const over = mine !== null && !isCurrent(validUntil(mine), now);
  const moment = `${floorHour(now)} ${online} ${attempt} ${over}`;
  const retry = useCallback(() => {
    retryNow();
    setAttempt((n) => n + 1);
  }, []);

  useEffect(() => {
    const stop = new AbortController();
    const show = (result: Result<Loaded<T>>) => {
      if (!stop.signal.aborted) setKept({ question, moment, result });
    };
    ask(score, useApp.getState(), period, stop.signal, show).catch(() => show(err(appError('internal'))));
    return () => stop.abort();
  }, [ask, score, period, question, moment]);

  // The source came back by itself: nobody has to press a button for that.
  const failed = kept?.moment === moment && !kept.result.ok && kept.result.error.retryable;
  const pause = failed && !kept.result.ok ? (kept.result.error.retryAfter ?? 0) * SECOND : 0;
  useEffect(() => {
    if (!failed || !online) return;
    const timer = setTimeout(retry, Math.max(MINUTE, pause));
    return () => clearTimeout(timer);
  }, [failed, online, pause, retry]);

  const state = (): Asked<T> => {
    // An answer to another question is not an old answer to this one.
    if (kept?.question !== question) return { status: 'loading' };
    const { result } = kept;
    const refreshing = kept.moment !== moment;
    if (!result.ok) return refreshing ? { status: 'loading' } : { status: 'error', error: result.error };
    const { value, freshness: f } = result.value;
    // A verdict that has ended is never shown as allowed: the new one is on its way.
    if (over && refreshing) return { status: 'loading' };
    const freshness = { ...f, ageMs: Math.max(f.ageMs, now - f.fetchedAt) };
    return { status: 'ready', value, freshness, refreshing };
  };
  return [state(), retry];
}
const ofRanking = (r: Ranking) => r;
const ofHome = (h: Home) => h.ranking;
export const useRanking = (period: Period) => useAsked(askRanking, period, ofRanking);
export const useHome = () => useAsked(askHome, 'week', ofHome);

/** Safety of this hour at the place of the forecast. null = nobody has looked. */
export const safetyNow = (home: Home): SafetyResult | null =>
  home.forecast?.hours[0]?.verdicts[0]?.recommendation.safety ?? null;
