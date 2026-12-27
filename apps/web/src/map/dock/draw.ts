import { type FishingWindow, type TideSeries, type UtcMs, HOUR, addHours, toCivil } from '@marea/shared';
import { tideAt } from '@marea/tides';
import { type Format } from '../../i18n/format.ts';
import { paletteBytes } from '../style/palette.ts';
import { readTokens } from '../style/tokens.ts';
import { type DayOnRule, type HourMark, type Night, type Scale, type Span, xOf } from './timeline.ts';

export interface RuleColours {
  readonly face: string;
  readonly ink: string;
  readonly ink2: string;
  readonly rule2: string;
  readonly edge: string;
  readonly accent: string;
  readonly tide: string;
  readonly onTide: string;
  readonly past: string;
  readonly night: string;
  readonly danger: string;
  readonly dot: string;
  readonly palette: Uint8Array;
}
export function readRuleColours(): RuleColours {
  const css = getComputedStyle(document.documentElement);
  const v = (name: string) => css.getPropertyValue(`--c-${name}`).trim();
  const map = readTokens();
  return {
    face: v('face'), ink: v('ink'), ink2: v('ink-2'), rule2: v('rule-2'), edge: v('edge'), accent: v('accent'),
    tide: v('tide'), onTide: v('on-tide'), past: v('tide-past'), night: v('night-band'), danger: v('danger-text'),
    dot: map.scoreDot, palette: paletteBytes(map.score),
  }; // prettier-ignore
}

export interface RuleData {
  readonly span: Span;
  readonly days: readonly DayOnRule[];
  readonly nights: readonly Night[];
  readonly series: TideSeries | null;
  readonly marks: readonly HourMark[];
  readonly windows: readonly FishingWindow[];
}
/** With the whole week in sight a wave is narrower than its time: the times of high water get a line above. */
const TIMES = 17;
const STRIP = 10;
const LABELS = 19;
const FONT = '14px "Sofia Sans", system-ui, sans-serif';

const pen = (
  g: CanvasRenderingContext2D,
  colour: string,
  width: number,
  dash: readonly number[] = [],
): void => {
  g.strokeStyle = colour;
  g.lineWidth = width;
  g.setLineDash([...dash]);
};
const stroke = (g: CanvasRenderingContext2D, ...points: readonly (readonly [number, number])[]): void => {
  g.beginPath();
  points.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.stroke();
};

/** The hand, over everything. */
export function drawHand(
  g: CanvasRenderingContext2D,
  height: number,
  scale: Scale,
  time: UtcMs,
  span: Span,
  c: RuleColours,
): void {
  const curve = height - STRIP - LABELS;
  const hx = xOf(time, time, scale, span);
  g.setLineDash([]);
  g.fillStyle = c.face;
  g.fillRect(hx - 3.5, 0, 7, curve + STRIP + 2);
  g.fillStyle = c.accent;
  g.fillRect(hx - 1.5, 0, 3, curve + STRIP + 2);
  g.beginPath();
  g.moveTo(hx - 7, 0);
  g.lineTo(hx + 7, 0);
  g.lineTo(hx, 9);
  g.fill();
}

/** Everything but the hand. Redraws the rule: under a millisecond for the forty hours of a phone, so it can follow the finger. */
export function drawRule(
  g: CanvasRenderingContext2D,
  height: number,
  scale: Scale,
  time: UtcMs,
  now: UtcMs,
  d: RuleData,
  c: RuleColours,
  f: Format,
): void {
  const w = scale.width;
  const curve = height - STRIP - LABELS;
  const x = (t: number) => xOf(t, time, scale, d.span);
  const seen = (t: number, margin = 60) => x(t) > -margin && x(t) < w + margin;
  g.clearRect(0, 0, w, height);
  g.save();
  g.fillStyle = c.night;
  for (const n of d.nights) g.fillRect(x(n.from), 0, x(n.to) - x(n.from), curve);

  tide(g, curve, w, x, now, d, c, f, scale);
  strip(g, curve, scale.pxPerHour, x, seen, d, c);
  hours(g, height, scale, x, seen, d, c, f);

  if (seen(now, 4)) {
    pen(g, c.accent, 2, [4, 3]);
    stroke(g, [x(now), 0], [x(now), curve + STRIP]);
  }
  g.restore();
}

function tide(
  g: CanvasRenderingContext2D,
  curve: number,
  w: number,
  x: (t: number) => number,
  now: UtcMs,
  { series, span }: RuleData,
  c: RuleColours,
  f: Format,
  scale: Scale,
): void {
  if (!series || series.turns.length < 2) return;
  const heights = series.turns.map((t) => t.height);
  const low = series.datum === 'lat' ? 0 : Math.min(...heights);
  const high = Math.max(...heights);
  const crest = scale.whole ? TIMES : 5;
  const y = (h: number) => curve - 3 - ((h - low) / Math.max(0.5, high - low)) * (curve - 3 - crest);
  const perPx = HOUR / scale.pxPerHour;
  const t0 = span.start + ((0 - x(span.start)) / scale.pxPerHour) * HOUR;
  const area = new Path2D();
  let open: number | null = null;
  let last = 0;
  for (let px = -3; px <= w + 3; px += 3) {
    const m = tideAt(series, Math.round(t0 + px * perPx) as UtcMs);
    if (!m) continue;
    if (open === null) {
      area.moveTo(px, curve);
      open = px;
    }
    area.lineTo(px, y(m.level.height));
    last = px;
  }
  if (open === null) return;
  area.lineTo(last, curve);
  area.closePath();
  g.fillStyle = c.tide;
  g.fill(area);
  if (x(now) > 0) {
    g.save();
    g.beginPath();
    g.rect(0, 0, x(now), curve);
    g.clip();
    g.fillStyle = c.past;
    g.fill(area);
    g.restore();
  }
  g.font = `700 ${FONT}`;
  g.textAlign = 'center';
  for (const turn of series.turns) {
    const tx = x(turn.t);
    if (tx < -30 || tx > w + 30) continue;
    const isHigh = turn.kind === 'high';
    if (scale.whole) {
      if (!isHigh || tx < 18 || tx > w - 18) continue;
      g.fillStyle = c.ink;
      g.textBaseline = 'top';
      g.fillText(f.clock(turn.t), tx, 2);
      continue;
    }
    const past = turn.t < now;
    g.fillStyle = isHigh && !past ? c.onTide : c.ink;
    // Highs inside the water, lows above it. A tide too small to hold the text gets it above.
    const top = y(turn.height);
    g.textBaseline = isHigh ? 'top' : 'bottom';
    g.fillText(f.clock(turn.t), tx, isHigh ? Math.min(top + 5, curve - 16) : Math.max(16, top - 2));
  }
}

function strip(
  g: CanvasRenderingContext2D,
  top: number,
  perHour: number,
  x: (t: number) => number,
  seen: (t: number) => boolean,
  d: RuleData,
  c: RuleColours,
): void {
  g.fillStyle = c.edge;
  g.fillRect(0, top, 1e4, 1);
  for (const m of d.marks) {
    if (!seen(m.t)) continue;
    const [left, right] = [Math.round(x(m.t)), Math.round(x(m.t + HOUR))];
    if (m.state === 'danger' || m.state === 'unknown') {
      g.save();
      g.beginPath();
      g.rect(left, top + 1, right - left, STRIP - 1);
      g.clip();
      pen(g, m.state === 'danger' ? c.danger : c.ink2, 2.5, m.state === 'danger' ? [] : [4, 3]);
      // Counted from the hour, so that the hatch travels with the rule.
      const first = Math.floor((left - x(d.span.start)) / 7) * 7 + x(d.span.start) - 14;
      for (let k = first; k < right + 14; k += 7) stroke(g, [k, top + STRIP], [k + STRIP, top]);
      g.restore();
      continue;
    }
    if (m.score === null) continue;
    const i = Math.round((m.score / 100) * 255) * 4;
    g.fillStyle = `rgb(${c.palette[i]} ${c.palette[i + 1]} ${c.palette[i + 2]})`;
    if (m.low)
      for (let k = left; k < right; k += 10) g.fillRect(k, top + 1, Math.min(5, right - k), STRIP - 1);
    else g.fillRect(left, top + 1, right - left, STRIP - 1);
    if (m.score >= 60 && m.state === 'allowed') {
      g.fillStyle = c.dot;
      const radius = m.score >= 75 ? 2.2 : 1.2;
      const dot = (cx: number) => {
        g.beginPath();
        g.arc(cx, top + STRIP / 2 + 0.5, radius, 0, 7);
        g.fill();
      };
      // On the tinted part only; with the whole week in sight, on one hour of every two.
      if (perHour < 10) {
        if (!m.low && Math.round(m.t / HOUR) % 2 === 0) dot((left + right) / 2);
      } else for (let k = left; k < right - 4; k += 10) dot(k + (m.low ? 2.5 : 5));
    }
  }
  for (const { start, end } of d.windows) {
    if (!seen(start) && !seen(end)) continue;
    pen(g, c.face, 6);
    stroke(g, [x(start), top - 5], [x(start), top + STRIP], [x(end), top + STRIP], [x(end), top - 5]);
    pen(g, c.ink, 3);
    stroke(g, [x(start), top - 5], [x(start), top + STRIP], [x(end), top + STRIP], [x(end), top - 5]);
  }
}

function hours(
  g: CanvasRenderingContext2D,
  height: number,
  scale: Scale,
  x: (t: number) => number,
  seen: (t: number) => boolean,
  d: RuleData,
  c: RuleColours,
  f: Format,
): void {
  g.textBaseline = 'alphabetic';
  g.textAlign = 'center';
  const base = height - 4;
  const every = scale.pxPerHour >= 18 ? 3 : 12;
  for (const day of d.days) {
    if (seen(day.start) && day.start > d.span.start) {
      pen(g, c.ink, 1);
      stroke(g, [Math.round(x(day.start)) + 0.5, 0], [Math.round(x(day.start)) + 0.5, height - LABELS]);
    }
    // By the wall clock, so days of 23 and 25 hours keep their labels right.
    for (let t: UtcMs = day.start; t < day.end; t = addHours(t, 1)) {
      if (!seen(t) || t < d.span.start || t > d.span.end + HOUR) continue;
      const { hour } = toCivil(t);
      if (hour % every !== 0) continue;
      const midnight = hour === 0;
      g.font = `${midnight ? 700 : 600} ${FONT}`;
      g.fillStyle = midnight ? c.ink : c.ink2;
      g.fillText(midnight ? f.dayShort(t) : String(hour), x(t), base);
    }
  }
}
