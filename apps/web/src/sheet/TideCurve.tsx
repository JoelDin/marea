import { type TideMoment, type UtcMs, HOUR, MINUTE, clamp, floorHour, utcMs } from '@marea/shared';
import { tideAt } from '@marea/tides';
import {
  type KeyboardEvent,
  type PointerEvent,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { type TideCurveComponent } from '../contracts.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { heightTicks, turnsBetween } from './model.ts';
import './sheet.css';

const HEIGHT = 176;
const TOP = 44; // room for time and height over a high water
const BOTTOM = 24; // hours
const LEFT = 26;
const STEP = 10 * MINUTE;

export interface NightBand {
  readonly from: UtcMs;
  readonly to: UtcMs;
}

/**
 * One day of tide. It is a slider for the keyboard: the arrows move hour by hour and read time, height and phase.
 * The drawing is hidden from screen readers and a table with the turns goes with it.
 */
export function TideChart({
  series,
  from,
  to,
  now,
  time,
  onPick,
  nights = [],
}: Parameters<TideCurveComponent>[0] & { readonly nights?: readonly NightBand[] }) {
  const { t } = useI18n();
  const f = useFormat();
  const id = useId();
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(358);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(() => setWidth(Math.max(240, el.clientWidth)));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  // The hand follows the chosen hour, but can also stand on hours the map does not offer.
  const [moved, setMoved] = useState<{ readonly from: UtcMs; readonly to: UtcMs } | null>(null);
  const reading = moved?.from === time ? moved.to : time;

  const curve = useMemo(() => {
    const points: { readonly t: UtcMs; readonly h: number }[] = [];
    for (let at = from as number; at <= to; at += STEP) {
      const m = tideAt(series, utcMs(at));
      if (m) points.push({ t: utcMs(at), h: m.level.height });
    }
    return points;
  }, [series, from, to]);
  if (curve.length < 2) return null;

  const heights = curve.map((p) => p.h);
  const lowest = Math.min(...heights, series.datum === 'lat' ? 0 : Infinity);
  const highest = Math.max(...heights);
  const right = width;
  const floor = HEIGHT - BOTTOM;
  const x = (at: number) => LEFT + ((at - from) / (to - from)) * (right - LEFT);
  const base = lowest - (highest - lowest) * 0.1;
  const y = (h: number) => floor - ((h - base) / (highest - base)) * (floor - TOP);
  const line = curve.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)} ${y(p.h).toFixed(1)}`).join('');
  const area = `${line}L${x(curve.at(-1)!.t).toFixed(1)} ${floor}L${x(curve[0]!.t).toFixed(1)} ${floor}Z`;
  const turns = turnsBetween(series, from, to);
  const today = now >= from && now < to;
  const turnX = (at: UtcMs) => clamp(x(at), LEFT + 22, right - 22);
  /** Above the highest part of the curve under the text, so that they never cross. */
  const turnTop = (turn: (typeof turns)[number]) => {
    const under = curve.filter((p) => Math.abs(x(p.t) - turnX(turn.t)) < 20).map((p) => y(p.h));
    return Math.min(y(turn.height), ...under) - 24;
  };
  // "Now" moves beside a high water written at the same height.
  const close = turns.find((turn) => Math.abs(turnX(turn.t) - x(now)) < 44 && turnTop(turn) < 28);
  const nowBefore = close !== undefined && turnX(close.t) > LEFT + 80;
  const nowLabel = close
    ? {
        x: turnX(close.t) + (nowBefore ? -24 : 24),
        textAnchor: nowBefore ? ('end' as const) : ('start' as const),
      }
    : { x: clamp(x(now), LEFT + 24, right - 24), textAnchor: 'middle' as const };
  const model = series.source.kind === 'model';
  const at = clamp(reading, from, to - 1);
  const moment = tideAt(series, utcMs(at));
  const words = (m: TideMoment) =>
    t('chart.tide.value', {
      time: f.clock(m.t),
      height: f.height(m.level.height),
      phase: t(`chart.tide.phase.${m.phase}`),
    });
  const go = (next: number) => {
    const hour = floorHour(utcMs(clamp(next, from, to - HOUR)));
    setMoved({ from: time, to: hour });
    onPick?.(hour);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 6, PageDown: -6 }[e.key];
    if (step !== undefined) go(floorHour(utcMs(at)) + step * HOUR);
    else if (e.key === 'Home') go(from);
    else if (e.key === 'End') go(to - HOUR);
    else return;
    e.preventDefault();
  };
  const onClick = (e: PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    go(from + ((e.clientX - r.left - LEFT) / (r.width - LEFT)) * (to - from));
  };
  const hours = Array.from({ length: 9 }, (_, i) => i * 3).filter((h) => width > 520 || h % 6 === 0);

  return (
    <div className="sheet-tide-chart">
      <div
        ref={box}
        role="slider"
        tabIndex={0}
        className="sheet-tide-slider"
        aria-label={t('chart.tide.label', { day: f.day(from) })}
        aria-describedby={`${id}-help`}
        aria-orientation="horizontal"
        aria-valuemin={0}
        aria-valuemax={Math.round((to - from) / HOUR) - 1}
        aria-valuenow={Math.floor((at - from) / HOUR)}
        aria-valuetext={moment ? words(moment) : ''}
        onKeyDown={onKeyDown}
        onPointerUp={onClick}
      >
        <svg
          viewBox={`0 0 ${width} ${HEIGHT}`}
          width="100%"
          height={HEIGHT}
          aria-hidden="true"
          focusable="false"
          data-model={model || undefined}
        >
          <clipPath id={`${id}-past`}>
            <rect x={0} y={0} width={today ? x(now) : now >= to ? width : 0} height={HEIGHT} />
          </clipPath>
          {nights.map((n) => (
            <rect
              key={n.from}
              className="sheet-night"
              x={x(Math.max(n.from, from))}
              width={Math.max(0, x(Math.min(n.to, to)) - x(Math.max(n.from, from)))}
              y={0}
              height={floor}
            />
          ))}
          <path d={area} className="sheet-tide-area" />
          <path d={area} className="sheet-tide-past" clipPath={`url(#${id}-past)`} />
          <path d={line} className="sheet-tide-line" />
          {heightTicks(lowest, highest).map((h) => (
            <g key={h}>
              <line x1={LEFT - 6} x2={LEFT} y1={y(h)} y2={y(h)} className="sheet-tick" />
              <text x={LEFT - 9} y={y(h) + 5} textAnchor="end">
                {f.number(h)}
              </text>
            </g>
          ))}
          <line x1={LEFT} x2={right} y1={floor} y2={floor} className="sheet-tick" />
          {hours.map((h) => {
            const px = x(Math.min(from + h * HOUR, to));
            return (
              <text
                key={h}
                x={px}
                y={HEIGHT - 5}
                textAnchor={h === 0 ? 'start' : h === 24 ? 'end' : 'middle'}
              >
                {h}
              </text>
            );
          })}
          {turns.map((turn) => {
            const px = turnX(turn.t);
            const top = turnTop(turn);
            return (
              <g key={turn.t} textAnchor="middle" className="sheet-turn">
                <text x={px} y={top}>
                  {f.clock(turn.t)}
                </text>
                <text x={px} y={top + 17} className="sheet-turn-height">
                  {f.height(turn.height)}
                </text>
              </g>
            );
          })}
          {today && (
            <g className="sheet-now">
              <line x1={x(now)} x2={x(now)} y1={close ? turnTop(close) + 22 : 16} y2={floor} />
              <text {...nowLabel} y={12}>
                {t('chart.tide.now')}
              </text>
            </g>
          )}
          {moment && !(today && Math.abs(at - now) < 5 * MINUTE) && (
            <g className="sheet-hand">
              <line x1={x(at)} x2={x(at)} y1={y(moment.level.height)} y2={floor} />
              <circle cx={x(at)} cy={y(moment.level.height)} r={6} />
            </g>
          )}
        </svg>
      </div>
      <p className="sheet-tide-reading">
        <span>{moment && words(moment)}</span>
        <span id={`${id}-help`} className="ui-hidden">
          {t('chart.tide.help')}
        </span>
      </p>
      <table className="ui-hidden">
        <caption>
          {t('chart.tide.table')}, {f.day(from)}
        </caption>
        <thead>
          <tr>
            <th scope="col">{t('chart.tide.kind')}</th>
            <th scope="col">{t('chart.tide.time')}</th>
            <th scope="col">{t('chart.tide.height')}</th>
          </tr>
        </thead>
        <tbody>
          {turns.map((turn) => (
            <tr key={turn.t}>
              <th scope="row">{t(`chart.tide.${turn.kind}`)}</th>
              <td>{f.clock(turn.t)}</td>
              <td>{f.height(turn.height)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export const TideCurve: TideCurveComponent = (props) => <TideChart {...props} />;
