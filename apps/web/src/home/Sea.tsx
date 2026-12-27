import { type SafetyOutlook, type Spot } from '@marea/shared';
import { useMemo } from 'react';
import { spotName } from '../app/spotName.ts';
import { type PointForecast } from '../contracts.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { shortCause } from './answer.ts';
import { useReferenceName } from './parts.tsx';
import { calmestReason, seaAhead, seaAreas, seaDays, seaHours, seaLine, seaTop } from './sea.ts';

/** Percent of the drawing where an instant falls. */
const share = (t: number, from: number, to: number) => ((t - from) / (to - from)) * 100;

/** The week of waves against our own limit. Hatching is what we do not recommend, also under the line. */
export function SeaChart({
  forecast,
  outlook,
  of,
}: {
  readonly forecast: PointForecast;
  readonly outlook: SafetyOutlook;
  /** The spot whose sea it is, when it is not that of the reference place. */
  readonly of: Spot | null;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  const reference = useReferenceName();
  const place = of ? spotName(of, i18n) : reference;
  const hours = useMemo(() => seaHours(forecast), [forecast]);
  const days = useMemo(() => seaDays(hours), [hours]);
  const { waveLimitM: limit, worst, calmest, from, to } = outlook;
  if (!worst || !calmest) return null;
  const top = seaTop(hours, limit);
  const y = (h: number) => (h / top) * 100;
  const chart = t('home.sea.chart', {
    low: f.height(calmest.waveHeightM),
    high: f.height(worst.waveHeightM),
    limit: f.height(limit),
  });
  const worstAt = share(worst.t, from, to);
  const calmAt = share(calmest.t, from, to);
  // The name of the limit covers what is behind it: it goes to the end where the curve is further from the line.
  const part = Math.ceil(hours.length / 4);
  const room = (list: typeof hours) =>
    Math.min(...list.map((h) => (h.height === null ? Infinity : Math.abs(h.height - limit))));
  const limitSide = room(hours.slice(-part)) > room(hours.slice(0, part)) ? 'end' : 'start';
  return (
    <figure className="home-sea">
      <figcaption>{place ? t('home.sea.head', { place }) : t('home.sea.headPlain')}</figcaption>
      <div className="home-sea-box" role="img" aria-label={chart}>
        {seaAreas(hours, top, false).map((p) => (
          <i key={p} className="home-sea-water" style={{ clipPath: p }} />
        ))}
        {seaAreas(hours, top, true).map((p) => (
          <i key={p} className="home-sea-danger" style={{ clipPath: p }} />
        ))}
        {days.slice(1).map((d) => (
          <i key={d.t} className="home-sea-day" style={{ left: `${d.from * 100}%` }} />
        ))}
        <svg viewBox={`0 0 ${hours.length} ${top}`} preserveAspectRatio="none" aria-hidden="true">
          <path d={seaLine(hours, top)} vectorEffect="non-scaling-stroke" />
        </svg>
        <span className="home-sea-limit" style={{ bottom: `${y(limit)}%` }}>
          <b data-side={limitSide}>{t('home.sea.limit', { limit: f.height(limit) })}</b>
        </span>
        <span
          className="home-sea-mark"
          data-kind="worst"
          style={{ left: `${Math.min(92, Math.max(8, worstAt))}%`, bottom: `${y(worst.waveHeightM)}%` }}
        >
          {f.height(worst.waveHeightM)}
        </span>
        <span
          className="home-sea-mark"
          data-kind="calm"
          style={{ left: `${calmAt}%`, bottom: `${y(calmest.waveHeightM)}%` }}
        >
          <i />
          <b
            data-above={y(calmest.waveHeightM) < 40 || undefined}
            data-edge={calmAt > 88 ? 'end' : calmAt < 12 ? 'start' : undefined}
          >
            {f.height(calmest.waveHeightM)}
          </b>
        </span>
      </div>
      <ol className="home-sea-days">
        {days.map((d) => {
          const [weekday, date] = f.dayShort(d.t).split(' ');
          const said =
            d.low === null || d.high === null
              ? `${f.day(d.t)}: ${t('ui.noData')}`
              : t('home.sea.day', { day: f.day(d.t), low: f.height(d.low), high: f.height(d.high) });
          return (
            <li key={d.t} style={{ flexGrow: d.to - d.from }}>
              <span className="ui-hidden">{said}</span>
              {d.to - d.from > 0.1 && (
                <span aria-hidden="true">
                  {weekday}
                  <b>{date}</b>
                </span>
              )}
            </li>
          );
        })}
      </ol>
      <p className="home-note">{t('home.sea.legend')}</p>
    </figure>
  );
}

/** How long it lasts, when it may ease and the calmest hour: described, never proposed. */
export function SeaWords({
  forecast,
  outlook: o,
}: {
  readonly forecast: PointForecast | null;
  readonly outlook: SafetyOutlook;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  if (o.hours.danger === 0 && o.hours.unknown > 0)
    return <p className="home-lead">{t('home.sea.unknown')}</p>;
  const why = calmestReason(o, forecast);
  const ahead = seaAhead(o, forecast ? seaHours(forecast) : []);
  const calm = o.calmest && {
    height: f.height(o.calmest.waveHeightM),
    day: f.day(o.calmest.t),
    time: f.clock(o.calmest.t),
  };
  return (
    <div className="home-words">
      <p className="home-lead">
        {o.firstUsable === null
          ? t('home.sea.never')
          : t('home.sea.maybe', { day: f.day(o.firstUsable), time: f.clock(o.firstUsable) })}{' '}
        {ahead?.kind === 'worse'
          ? t('home.sea.worse', { height: f.height(ahead.worst.waveHeightM), day: f.day(ahead.worst.t) })
          : ahead && t(`home.sea.${ahead.kind}`)}
      </p>
      {calm && (
        <p>
          {why.kind === 'other'
            ? t('home.sea.calmest.other', { ...calm, cause: shortCause(why.reason, i18n) })
            : t(`home.sea.calmest.${why.kind}`, calm)}
        </p>
      )}
    </div>
  );
}
