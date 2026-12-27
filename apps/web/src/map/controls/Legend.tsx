import { type MessageKey, SEABED_CLASSES } from '@marea/shared';
import { useEffect, useRef, useState } from 'react';
import { useApp } from '../../app/store.ts';
import { useFormat, useI18n } from '../../i18n/index.ts';
import { Icon, useLayout } from '../../ui/index.tsx';
import { useMap } from '../engine/state.ts';
import { useTheme } from '../look.ts';
import { paletteBytes } from '../style/palette.ts';
import { SYMBOL, seabedSymbols } from '../style/seabed.ts';
import { TEMPERATURE_STRENGTH } from '../gl/FieldLayer.ts';
import { readTokens } from '../style/tokens.ts';

const [WIDTH, BAR] = [120, 14];

function Swatch({ kind }: { readonly kind: 'score' | 'temperature' | 'low' | 'danger' | 'unknown' }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const theme = useTheme();
  const wide = kind === 'score' || kind === 'temperature';
  const width = wide ? WIDTH : 24;
  useEffect(() => {
    const g = ref.current?.getContext('2d');
    if (!ref.current || !g) return;
    const ratio = Math.min(3, devicePixelRatio);
    [ref.current.width, ref.current.height] = [width * ratio, BAR * ratio];
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const t = readTokens();
    g.fillStyle = t.sea;
    g.fillRect(0, 0, width, BAR);
    if (wide || kind === 'low') {
      const p = paletteBytes(kind === 'temperature' ? t.temperature : t.score);
      g.globalAlpha = kind === 'temperature' ? TEMPERATURE_STRENGTH : 1;
      for (let x = 0; x < width; x++) {
        const i = (wide ? Math.round((x / (width - 1)) * 255) : 150) * 4;
        g.fillStyle = `rgb(${p[i]} ${p[i + 1]} ${p[i + 2]})`;
        g.fillRect(x, 0, 1, BAR);
      }
      g.globalAlpha = 1;
      if (kind === 'low') {
        // The gaps of the map, one between every two rows of dots.
        g.fillStyle = t.sea;
        for (const y of [2, 9]) g.fillRect(0, y, width, 3);
      }
    }
    if (kind === 'score') {
      g.fillStyle = t.scoreDot;
      for (let row = 0; row < 3; row++)
        for (let x = row % 2 ? 5 : 0; x < width; x += 10) {
          const v = (x / width) * 100;
          if (v < 60) continue;
          g.beginPath();
          g.arc(x, 2 + row * 5, v >= 75 ? 2.2 : 1.2, 0, 7);
          g.fill();
        }
    }
    if (kind === 'danger' || kind === 'unknown') {
      g.strokeStyle = kind === 'danger' ? t.danger : t.labelSea;
      g.lineWidth = 2.5;
      if (kind === 'unknown') g.setLineDash([6, 4]);
      for (let x = -BAR; x < width; x += 11.3) {
        g.beginPath();
        g.moveTo(x, BAR);
        g.lineTo(x + BAR, 0);
        g.stroke();
      }
    }
  }, [kind, wide, width, theme]);
  return (
    <canvas ref={ref} style={{ width: `${width / 16}rem`, height: `${BAR / 16}rem` }} aria-hidden="true" />
  );
}

const SEABED: Record<(typeof SEABED_CLASSES)[number], MessageKey> = {
  rock: 'map.seabed.rock',
  coarse: 'map.seabed.coarse',
  mixed: 'map.seabed.mixed',
  sand: 'map.seabed.sand',
  muddySand: 'map.seabed.muddySand',
  mud: 'map.seabed.mud',
  unknown: 'map.seabed.unknown',
};
/** Seven rows hide a whole ría of a phone: there they wait behind a button. */
function SeabedKey() {
  const { t } = useI18n();
  const phone = useLayout() === 'phone';
  const [open, setOpen] = useState(false);
  if (!phone) return <SeabedList />;
  return (
    <div className="map-legend-fold">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t('map.legend.seabed')}
        <Icon name={open ? 'chevronDown' : 'chevronUp'} size={20} />
      </button>
      {open && <SeabedList />}
    </div>
  );
}
function SeabedList() {
  const { t } = useI18n();
  const theme = useTheme();
  const box = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const tokens = readTokens();
    const symbols = seabedSymbols(tokens.contour);
    const step = symbols.height;
    box.current?.querySelectorAll('canvas').forEach((c) => {
      const g = c.getContext('2d');
      if (!g) return;
      c.width = c.height = step;
      g.fillStyle = tokens.sea;
      g.fillRect(0, 0, step, step);
      const i = SEABED_CLASSES.findIndex((k) => k === c.dataset['kind']);
      g.drawImage(symbols, i * step, 0, step, step, 0, 0, step, step);
    });
  }, [theme]);
  return (
    <ul className="map-legend-seabed" ref={box}>
      {(Object.keys(SEABED) as (keyof typeof SEABED)[]).map((k) => (
        <li key={k}>
          <canvas data-kind={k} style={{ width: SYMBOL, height: SYMBOL }} aria-hidden="true" />
          {t(SEABED[k])}
        </li>
      ))}
    </ul>
  );
}

/** The key of what is on screen now, never of what might be. */
export function Legend() {
  const { t } = useI18n();
  const f = useFormat();
  const layers = useApp((s) => s.settings.layers);
  const worst = useMap((s) => s.worst);
  const low = useMap((s) => s.anyLowConfidence);
  const drawn = useMap((s) => s.frames > 0 && !s.scoreFailed);
  const yields = useMap((s) => s.legendYields);
  const anyIndex = useMap((s) => s.anyIndex);
  const [coldest, warmest] = useMap((s) => s.temperature);
  const score = layers.includes('score') && drawn && anyIndex;
  const temperature = layers.includes('temperature');
  const bad = drawn && (worst === 'danger' || worst === 'unknown') ? worst : null;
  const seabed = layers.includes('seabed');
  if (!score && !temperature && !seabed && !bad) return null;
  return (
    <div className="map-legend" data-yields={yields || undefined}>
      {(score || temperature) && (
        <figure>
          <figcaption>{t(temperature ? 'map.legend.temperature' : 'map.legend.index')}</figcaption>
          <Swatch kind={temperature ? 'temperature' : 'score'} />
          <p className="map-legend-scale" data-kind={temperature ? 'temperature' : 'score'}>
            {temperature
              ? [coldest, (coldest + warmest) / 2, warmest].map((v) => <span key={v}>{f.number(v)}°</span>)
              : [0, 60, 75, 100].map((v) => (
                  <span key={v} style={{ left: `${v}%` }}>
                    {v}
                  </span>
                ))}
          </p>
        </figure>
      )}
      {seabed && <SeabedKey />}
      {score && low && (
        <p>
          <Swatch kind="low" />
          {t('map.legend.low')}
        </p>
      )}
      {bad && (
        <p>
          <Swatch kind={bad} />
          {t(bad === 'danger' ? 'map.legend.danger' : 'map.legend.unknown')}
        </p>
      )}
    </div>
  );
}

/** Round length that fits in about 100 px. */
export function niceScale(
  metresPerPixel: number,
  max = 110,
): { readonly metres: number; readonly px: number } {
  const limit = metresPerPixel * max;
  const ten = 10 ** Math.floor(Math.log10(limit));
  const metres = ([5, 2, 1].find((k) => k * ten <= limit) ?? 1) * ten;
  return { metres, px: metres / metresPerPixel };
}
export function ScaleBar() {
  const f = useFormat();
  const mpp = useMap((s) => s.metresPerPixel);
  const { metres, px } = niceScale(mpp);
  return (
    <p className="map-scale" style={{ width: px }} aria-hidden="true">
      {metres < 1000 ? f.depth(metres) : f.distance(metres / 1000)}
    </p>
  );
}
