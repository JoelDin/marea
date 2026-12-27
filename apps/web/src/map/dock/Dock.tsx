import { type UtcMs, DAY, HOUR, MINUTE, floorHour, toCivilDate } from '@marea/shared';
import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useApp } from '../../app/store.ts';
import { useFormat, useI18n } from '../../i18n/index.ts';
import { Icon, announce, useLayout } from '../../ui/index.tsx';
import { prefersReducedMotion, useTheme } from '../look.ts';
import { type RuleData, drawHand, drawRule, readRuleColours } from './draw.ts';
import { isAtNow, useHand } from './hand.ts';
import {
  SIDE_PX,
  type DaySummary,
  type Span,
  daysIn,
  marksOf,
  nightsOf,
  scaleFor,
  snap,
  snapMarks,
  spanFrom,
  stepTime,
  summarise,
  timeAtX,
  wholeSpan,
  withinSpan,
} from './timeline.ts';
import { spoken, tideWords } from './words.ts';

const INERTIA_MS = 300;
const TRAVEL_MS = 420;
const easeOut = (x: number) => 1 - (1 - x) ** 3;
/** Finger movement in pixels that still counts as a tap. */
const TAP_PX = 6;

/** Moves the hand with an animation, or at once without motion. One movement at a time. */
function useTravel() {
  const frame = useRef(0);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  return useMemo(() => {
    const stop = () => cancelAnimationFrame(frame.current);
    const go = (target: number, ms: number) => {
      stop();
      const { time: from, now, setTime } = useApp.getState();
      const to = withinSpan(target, spanFrom(now));
      if (prefersReducedMotion() || ms === 0 || from === to) {
        setTime(to, false);
        return;
      }
      const began = performance.now();
      const step = (at: number) => {
        const x = Math.min(1, Math.max(0, (at - began) / ms));
        setTime(withinSpan(from + (to - from) * easeOut(x), spanFrom(now)), x < 1);
        if (x < 1) frame.current = requestAnimationFrame(step);
      };
      frame.current = requestAnimationFrame(step);
    };
    return { go, stop };
  }, []);
}

/** Reading, rule and days: the one clock of the screen. Drawn by hand while it moves; React only at rest. */
export function Dock({ host }: { readonly host: Element }) {
  const { t } = useI18n();
  const travel = useTravel();
  return createPortal(
    <div className="map-dock">
      <Reading onNow={() => travel.go(useApp.getState().now, TRAVEL_MS)} />
      <Rule travel={travel} />
      <Days label={t('map.dock.days')} onPick={(at) => travel.go(at, TRAVEL_MS)} />
    </div>,
    host,
  );
}

function Reading({ onNow }: { readonly onNow: () => void }) {
  const i18n = useI18n();
  const f = useFormat();
  const clock = useRef<HTMLElement>(null);
  const day = useRef<HTMLElement>(null);
  const tide = useRef<HTMLElement>(null);
  const turn = useRef<HTMLElement>(null);
  const wait = useRef<HTMLElement>(null);
  const loading = useHand((s) => s.loading);
  const atNow = useApp((s) => isAtNow(s.time, s.now));
  useEffect(() => {
    const write = (el: HTMLElement | null, text: string) => {
      if (el && el.textContent !== text) el.textContent = text;
    };
    const update = () => {
      const { time, now } = useApp.getState();
      const { series } = useHand.getState();
      const words = tideWords(series, time, i18n, f);
      write(clock.current, f.clock(time));
      write(day.current, toCivilDate(time) === toCivilDate(now) ? '' : f.dayShort(time));
      write(tide.current, words?.state ?? i18n.t(loading ? 'map.tide.loading' : 'map.tide.none'));
      write(turn.current, words?.turn ?? '');
      write(wait.current, words && isAtNow(time, now) ? words.next.slice(words.turn.length) : '');
    };
    update();
    const off = [useApp.subscribe((s) => s.time, update), useApp.subscribe((s) => s.now, update)];
    off.push(useHand.subscribe(update));
    return () => off.forEach((x) => x());
  }, [i18n, f, loading]);
  return (
    // The slider says the same in one sentence.
    <div className="map-reading">
      <p className="map-reading-clock" aria-hidden="true">
        <b ref={clock} />
        <span ref={day} />
      </p>
      <p className="map-reading-tide" aria-hidden="true">
        <b ref={tide} />
        <span className="map-reading-next">
          <span ref={turn} />
          <span ref={wait} />
        </span>
      </p>
      {atNow ? (
        <span className="map-now">{i18n.t('map.dock.isNow')}</span>
      ) : (
        <button type="button" className="map-now-button" onClick={onNow}>
          {i18n.t('map.dock.now')}
        </button>
      )}
    </div>
  );
}

function useRuleData(): Omit<RuleData, 'axis'> {
  const { series, forecast, point } = useHand();
  const start = useApp((s) => floorHour(s.now));
  const fallback = useApp((s) => s.openingPoint);
  return useMemo(() => {
    const span = spanFrom(start);
    const days = daysIn(span, point ?? fallback);
    const windows = days.flatMap((d) => {
      const s = summarise(d, forecast);
      return s.kind === 'window' ? [s.window] : [];
    });
    return { span, days, nights: nightsOf(days), series, marks: marksOf(forecast), windows };
  }, [start, series, forecast, point, fallback]);
}

function Rule({ travel }: { readonly travel: ReturnType<typeof useTravel> }) {
  const i18n = useI18n();
  const f = useFormat();
  const theme = useTheme();
  const phone = useLayout() === 'phone';
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const week = useRuleData();
  const { scale, data } = useMemo(() => {
    const all = wholeSpan(week.span);
    const whole = scaleFor(size.width, phone, (all.end - all.start) / HOUR);
    return { scale: whole, data: { ...week, axis: whole.whole ? all : week.span } };
  }, [week, size.width, phone]);
  /** Limits of what the rule draws, for a hand whose limits are `span`. */
  const axisOf = (span: Span) => (scale.whole ? wholeSpan(span) : span);
  const marks = useMemo(
    () => (now: UtcMs) => snapMarks(now, data.series?.turns ?? [], data.days, data.windows),
    [data],
  );

  useEffect(() => {
    const el = box.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const o = new ResizeObserver(([e]) => {
      if (e) setSize({ width: Math.round(e.contentRect.width), height: Math.round(e.contentRect.height) });
    });
    o.observe(el);
    return () => o.disconnect();
  }, []);

  useEffect(() => {
    const el = canvas.current;
    const g = el?.getContext('2d');
    if (!el || !g || size.width === 0) return;
    const ratio = Math.min(3, devicePixelRatio);
    el.width = size.width * ratio;
    el.height = size.height * ratio;
    // `theme` is read here through the page's styles.
    const colours = readRuleColours();
    let frame = 0;
    const paint = (to: CanvasRenderingContext2D, time: UtcMs, now: UtcMs) => {
      to.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawRule(to, size.height, scale, time, now, data, colours, f);
    };
    // When only the hand moves, the week behind it is drawn once and copied.
    let still: { readonly g: CanvasRenderingContext2D; now: UtcMs | null } | null = null;
    if (scale.whole) {
      const copy = document.createElement('canvas');
      [copy.width, copy.height] = [el.width, el.height];
      const to = copy.getContext('2d');
      if (to) still = { g: to, now: null };
    }
    const draw = () => {
      frame = 0;
      const { time, now } = useApp.getState();
      if (still && still.now !== now) paint(still.g, (still.now = now), now);
      if (still) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, el.width, el.height);
        g.drawImage(still.g.canvas, 0, 0);
      } else paint(g, time, now);
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      drawHand(g, size.height, scale, time, data.axis, colours);
    };
    // At most once per frame, however often the pointer reports.
    const later = () => (frame ||= requestAnimationFrame(draw));
    draw();
    // Canvas text does not wait for the font by itself.
    void document.fonts?.load('700 14px "Sofia Sans"').then(() => {
      if (still) still.now = null;
      later();
    });
    const off = [useApp.subscribe((s) => s.time, later), useApp.subscribe((s) => s.now, later)];
    return () => {
      cancelAnimationFrame(frame);
      off.forEach((x) => x());
    };
  }, [size, scale, data, f, theme]);

  // What assistive technology hears: kept up to date on the element, announced once the hour settles.
  useEffect(() => {
    let settled: ReturnType<typeof setTimeout> | undefined;
    const sentence = () => {
      const { time, now } = useApp.getState();
      return spoken(time, now, useHand.getState(), i18n, f);
    };
    const update = () => {
      const el = box.current;
      const { time, now } = useApp.getState();
      const span = spanFrom(now);
      el?.setAttribute('aria-valuenow', String(Math.round((time - span.start) / MINUTE)));
      el?.setAttribute('aria-valuemax', String((span.end - span.start) / MINUTE));
      el?.setAttribute('aria-valuetext', sentence());
    };
    const onTime = () => {
      update();
      clearTimeout(settled);
      settled = setTimeout(() => {
        // The focused slider is already read by itself.
        if (document.activeElement !== box.current && !isFollowing()) announce(sentence());
      }, 500);
    };
    const isFollowing = () => useApp.getState().time === useApp.getState().now;
    update();
    const off = [useApp.subscribe((s) => s.time, onTime), useHand.subscribe(update)];
    return () => {
      clearTimeout(settled);
      off.forEach((x) => x());
    };
  }, [i18n, f]);

  const drag = useRef<{
    id: number;
    x: number;
    time: number;
    moved: number;
    trail: [number, number][];
  } | null>(null);
  const localX = (e: PointerEvent) => e.clientX - (box.current?.getBoundingClientRect().left ?? 0);
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0 || drag.current) return;
    travel.stop();
    box.current?.setPointerCapture(e.pointerId);
    const { time } = useApp.getState();
    drag.current = { id: e.pointerId, x: e.clientX, time, moved: 0, trail: [[e.timeStamp, e.clientX]] };
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    d.moved = Math.max(d.moved, Math.abs(e.clientX - d.x));
    d.trail.push([e.timeStamp, e.clientX]);
    while (d.trail.length > 2 && e.timeStamp - d.trail[0]![0] > 80) d.trail.shift();
    if (d.moved < TAP_PX) return;
    const { now, setTime } = useApp.getState();
    const span = spanFrom(now);
    const to = scale.whole
      ? timeAtX(localX(e), 0, scale, axisOf(span))
      : d.time - ((e.clientX - d.x) / scale.pxPerHour) * HOUR;
    setTime(withinSpan(to, span), true);
  };
  const onUp = (e: PointerEvent) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    const { now, time } = useApp.getState();
    const span = spanFrom(now);
    const land = (raw: number, ms: number) => {
      const s = snap(withinSpan(raw, span), marks(now));
      if (s.snapped) navigator.vibrate?.(10);
      travel.go(s.t, ms);
    };
    if (e.type === 'pointercancel') return land(time, 0);
    if (d.moved < TAP_PX) return land(timeAtX(localX(e), time, scale, axisOf(span)), TRAVEL_MS);
    const [first, last] = [d.trail[0]!, d.trail.at(-1)!];
    // A finger that stopped before lifting carries no speed.
    const still = scale.whole || e.timeStamp - last[0] > 60 || last[0] === first[0] || prefersReducedMotion();
    const speed = still ? 0 : (last[1] - first[1]) / (last[0] - first[0]);
    // An ease-out cubic starts at three times its mean speed: this distance keeps the speed of the finger.
    const glide = (-speed * INERTIA_MS) / 3;
    land(time + (glide / scale.pxPerHour) * HOUR, Math.abs(glide) > 2 ? INERTIA_MS : 120);
  };
  const onKey = (e: KeyboardEvent) => {
    const { time, now } = useApp.getState();
    const span = spanFrom(now);
    const by = e.shiftKey ? HOUR : 10 * MINUTE;
    const to: Record<string, number> = {
      ArrowRight: stepTime(time, by),
      ArrowUp: stepTime(time, by),
      ArrowLeft: stepTime(time, -by),
      ArrowDown: stepTime(time, -by),
      PageUp: time + DAY,
      PageDown: time - DAY,
      Home: now,
      End: span.end,
    };
    const target = to[e.key];
    if (target === undefined || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault();
    travel.stop();
    useApp.getState().setTime(withinSpan(target, span), false);
  };

  return (
    <div
      ref={box}
      className="map-rule"
      data-whole={scale.whole || undefined}
      role="slider"
      tabIndex={0}
      aria-label={i18n.t('map.dock.slider')}
      aria-valuemin={0}
      aria-valuemax={0}
      aria-valuenow={0}
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
      onKeyDown={onKey}
    >
      <canvas ref={canvas} aria-hidden="true" />
    </div>
  );
}

function Days({ label, onPick }: { readonly label: string; readonly onPick: (t: number) => void }) {
  const { t } = useI18n();
  const f = useFormat();
  const forecast = useHand((s) => s.forecast);
  const point = useHand((s) => s.point);
  const loading = useHand((s) => s.loading);
  const start = useApp((s) => floorHour(s.now));
  const fallback = useApp((s) => s.openingPoint);
  const today = useApp((s) => toCivilDate(s.time));
  const { days, rest, columns } = useMemo(() => {
    const span = spanFrom(start);
    const all = daysIn(span, point ?? fallback);
    const seven = all.slice(0, 7).map((d) => ({ ...d, summary: summarise(d, forecast) }));
    const last = all[7] ?? null;
    // Hours of each day, so that the tabs of a wide screen have the width of their day on the rule.
    const hours = seven.map((d) => (Math.min(d.end, span.end) - d.start) / HOUR);
    const left = last ? (span.end - last.start) / HOUR : 0;
    return {
      days: seven,
      rest: last && left >= 9 ? last : null,
      columns: [...hours, left].map((h) => `minmax(0, ${h}fr)`).join(' '),
    };
  }, [start, point, fallback, forecast]);
  const says = (s: DaySummary) => {
    switch (s.kind) {
      case 'window': {
        const hours = f.window(s.window.start, s.window.end, true);
        const low = s.window.confidence.band === 'low';
        const spoken = t(low ? 'map.day.maybe' : 'map.day.best', {
          window: f.windowInWords(s.window.start, s.window.end),
        });
        return { shown: low ? `≈${hours}` : hours, spoken };
      }
      case 'danger':
        return { shown: t('map.day.danger'), spoken: t('map.day.dangerSpoken') };
      case 'flat':
        return { shown: t('map.day.flat'), spoken: t('map.day.flatSpoken') };
      case 'noData':
        return loading
          ? { shown: '…', spoken: t('ui.loading') }
          : { shown: t('map.day.noData'), spoken: t('map.day.noData') };
      case 'none':
        return { shown: '—', spoken: t('map.day.noneSpoken') };
    }
  };
  return (
    <div
      className="map-days"
      role="group"
      aria-label={label}
      style={{ '--days': columns, '--side': `${SIDE_PX}px` }}
    >
      {days.map((d, i) => {
        const text = says(d.summary);
        const at =
          d.summary.kind === 'window' ? d.summary.window.start : i === 0 ? start : d.start + 12 * HOUR;
        return (
          <button
            key={d.date}
            type="button"
            data-kind={d.summary.kind}
            aria-pressed={d.date === today}
            onClick={() => onPick(i === 0 && at <= useApp.getState().now ? useApp.getState().now : at)}
          >
            <span>{i === 0 ? t('map.today') : f.dayShort(d.start)}</span>
            <b>
              {d.summary.kind === 'danger' && <Icon name="danger" size={14} />}
              {text.shown}
            </b>
            {/* Part of the name, which so contains what is on screen. */}
            <span className="ui-hidden">{`. ${i === 0 ? '' : `${f.day(d.start)}. `}${text.spoken}`}</span>
          </button>
        );
      })}
      {/* The hours left over of an eighth day: seen only where the whole rule is, and too few for a tab. */}
      {rest && (
        <span className="map-days-rest" aria-hidden="true">
          {f.dayShort(rest.start)}
        </span>
      )}
    </div>
  );
}
