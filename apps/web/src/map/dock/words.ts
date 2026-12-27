import {
  type MessageKey,
  type SafetyLevel,
  type TideSeries,
  type UtcMs,
  floorHour,
  toCivilDate,
} from '@marea/shared';
import { tideAt } from '@marea/tides';
import { type I18n, type PointForecast } from '../../contracts.ts';
import { shownScore } from '../../ui/index.tsx';
import { type Format } from '../../i18n/format.ts';

export interface TideWords {
  /** "Marea subiendo, 2,7 m" */
  readonly state: string;
  /** "pleamar 18:59, en 2 h 29 min" */
  readonly next: string;
  /** The same without the wait, which is counted from the hour asked for and means little away from the present. */
  readonly turn: string;
}
/** Model tides are approximate, and without a known zero their height would mean nothing to anyone. */
export function tideWords(
  series: TideSeries | null,
  t: UtcMs,
  { t: tr }: Pick<I18n, 't'>,
  f: Format,
): TideWords | null {
  const m = series && tideAt(series, t);
  if (!series || !m) return null;
  const approx = series.source.kind === 'model';
  const phase = tr(`map.tide.${m.phase === 'slackHigh' || m.phase === 'slackLow' ? 'slack' : m.phase}`);
  const height = m.level.datum === 'lat' ? `, ${approx ? '≈ ' : ''}${f.height(m.level.height)}` : '';
  const turn = tr(m.next.kind === 'high' ? 'map.tide.high' : 'map.tide.low', {
    time: `${approx ? '≈ ' : ''}${f.clock(m.next.t)}`,
  });
  return {
    state: phase + height,
    turn,
    next: turn + tr('map.tide.wait', { wait: f.duration(m.next.t - t) }),
  };
}
const SAFETY: Record<SafetyLevel, MessageKey> = {
  ok: 'map.safety.ok',
  caution: 'map.safety.caution',
  unknown: 'map.safety.unknown',
  danger: 'map.safety.danger',
};
export const verdictAt = (f: PointForecast | null, t: UtcMs) =>
  f?.hours.find((h) => h.t === floorHour(t))?.verdicts[0] ?? null;

/** The whole reading in a sentence, for the slider and for the announcement when the hour settles. */
export function spoken(
  t: UtcMs,
  now: UtcMs,
  hand: { readonly series: TideSeries | null; readonly forecast: PointForecast | null },
  i18n: Pick<I18n, 't'>,
  f: Format,
): string {
  const tide = tideWords(hand.series, t, i18n, f);
  const v = verdictAt(hand.forecast, t);
  const day = toCivilDate(t) === toCivilDate(now) ? i18n.t('map.today') : f.day(t);
  const parts = [`${day}, ${f.clock(t)}`];
  if (tide) parts.push(tide.state);
  if (v) {
    const { level } = v.recommendation.safety;
    if (level !== 'ok') parts.push(i18n.t(SAFETY[level]));
    // An index beside a danger would read as a reason to go.
    if ((level === 'ok' || level === 'caution') && v.result.kind === 'scored')
      parts.push(
        i18n.t('map.dock.index', {
          index: shownScore(v.result.score, v.result.confidence.band),
          confidence: i18n.t(`map.confidence.${v.result.confidence.band}`),
        }),
      );
  }
  return `${parts.join('. ')}.`;
}
