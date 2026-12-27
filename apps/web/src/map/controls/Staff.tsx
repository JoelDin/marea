import { type TideSeries, DAY, HORIZON_HOURS, HOUR } from '@marea/shared';
import { tideAt } from '@marea/tides';
import { useEffect, useRef } from 'react';
import { useApp } from '../../app/store.ts';
import { useFormat } from '../../i18n/index.ts';
import { Icon, useLayout } from '../../ui/index.tsx';
import { useHand } from '../dock/hand.ts';
import { useTheme } from '../look.ts';

/** Metres at the top of the staff: the highest tide of the week, rounded up. */
export function staffRange(series: TideSeries, from: number): number {
  const week = series.turns.filter((x) => x.t > from - DAY / 2 && x.t < from + HORIZON_HOURS * HOUR);
  return Math.max(1, Math.ceil(Math.max(...week.map((x) => x.height)) - 1e-6));
}
const MIN_HEIGHT = 300;
/** Zero is this far from the lower edge, so that the flag never hides behind the controls of the shell. */
const FOOT = 82;

/**
 * The painted gauge of a harbour. Decorative: the dock says the same in words. Without a known zero there is no
 * staff, since its numbers would be invented.
 */
export function Staff() {
  const f = useFormat();
  const layout = useLayout();
  const theme = useTheme();
  const series = useHand((s) => s.series);
  const box = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const flag = useRef<HTMLDivElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const shown = series !== null && series.datum === 'lat' && layout !== 'landscape';
  useEffect(() => {
    const [el, c, g] = [box.current, canvas.current, canvas.current?.getContext('2d')];
    if (!shown || !el || !c || !g || !flag.current) return;
    const fine = layout === 'desktop';
    const numerals = layout !== 'phone';
    const approx = series.source.kind === 'model';
    const top = staffRange(series, useApp.getState().now);
    let [w, h] = [0, 0];
    let frame = 0;
    const css = getComputedStyle(document.documentElement);
    const v = (name: string) => css.getPropertyValue(name).trim();
    const colours = { face: v('--c-face'), ink: v('--c-ink'), tide: v('--c-tide'), on: v('--c-on-tide') };
    const y = (m: number) => h - FOOT - (m / top) * (h - FOOT - 18);
    const draw = () => {
      frame = 0;
      const now = tideAt(series, useApp.getState().time);
      el.dataset['off'] = String(!now || h < MIN_HEIGHT);
      if (!now || h < MIN_HEIGHT) return;
      const level = now.level.height;
      const ratio = Math.min(3, devicePixelRatio);
      g.setTransform(ratio, 0, 0, ratio, 0, 0);
      g.fillStyle = colours.face;
      g.fillRect(0, 0, w, h);
      const water = y(level);
      if (approx) {
        g.save();
        g.beginPath();
        g.rect(0, water, w, h - water);
        g.clip();
        g.strokeStyle = colours.tide;
        g.lineWidth = 3;
        for (let k = -w; k < h; k += 7) {
          g.beginPath();
          g.moveTo(0, k);
          g.lineTo(w, k + w);
          g.stroke();
        }
        g.restore();
      } else {
        g.fillStyle = colours.tide;
        g.fillRect(0, water, w, h - water);
      }
      // Alternating blocks, as on a real staff, readable over air and over water.
      const step = fine ? 0.1 : 0.5;
      const block = fine ? 14 : numerals ? 12 : 9;
      for (let i = 0; i * step < top; i++) {
        if (i % 2) continue;
        const [a, b] = [y((i + 1) * step), y(i * step)];
        g.fillStyle = a >= water && !approx ? colours.on : colours.ink;
        g.fillRect(w - block, a, block, b - a);
      }
      if (numerals) {
        g.font = `800 ${fine ? 28 : 24}px "Sofia Sans Extra Condensed", "Arial Narrow", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        for (let m = 1; m < top; m++) {
          const at = y(m);
          g.fillStyle = at - 10 > water && !approx ? colours.on : colours.ink;
          // The number at the surface would be cut by it, and the flag is there anyway.
          if (Math.abs(at - water) > 14) g.fillText(String(m), (w - block) / 2, at + 1);
        }
      }
      g.fillStyle = colours.ink;
      g.fillRect(w - 2, 0, 2, h);
      if (text.current) text.current.textContent = `${approx ? '≈ ' : ''}${f.height(level)}`;
      flag.current!.style.transform = `translateY(${Math.max(18, water)}px)`;
      flag.current!.dataset['rising'] = String(now.next.kind === 'high');
    };
    const later = () => (frame ||= requestAnimationFrame(draw));
    const o = new ResizeObserver(() => {
      [w, h] = [el.clientWidth, el.clientHeight];
      const ratio = Math.min(3, devicePixelRatio);
      [c.width, c.height] = [w * ratio, h * ratio];
      draw();
    });
    o.observe(el);
    void document.fonts?.load('800 28px "Sofia Sans Extra Condensed"').then(later);
    const off = useApp.subscribe((s) => s.time, later);
    return () => {
      o.disconnect();
      off();
      cancelAnimationFrame(frame);
    };
  }, [series, shown, layout, theme, f]);
  if (!shown) return null;
  return (
    <div className="map-staff" ref={box} aria-hidden="true" data-off="true">
      <canvas ref={canvas} />
      <div className="map-staff-flag" ref={flag}>
        <span ref={text} />
        <Icon name="tideRising" size={20} />
        <Icon name="tideFalling" size={20} />
      </div>
    </div>
  );
}
