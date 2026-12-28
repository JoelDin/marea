import { type LatLon, distanceKm, floorHour } from '@marea/shared';
import { tideAt } from '@marea/tides';
import { type ReactNode } from 'react';
import { useFavourites } from '../app/Favourites.tsx';
import { spotName } from '../app/spotName.ts';
import { useApp } from '../app/store.ts';
import { type CompareSheetComponent, type PointForecast } from '../contracts.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { levelKey } from '../score/text.ts';
import { Button, ErrorNote, Loading, Notice, ScoreBadge, SheetHead, Skeleton } from '../ui/index.tsx';
import {
  SAME_SPOT_KM,
  type Verdict,
  compareVerdicts,
  depthAt,
  hourAt,
  shownResult,
  spotAt,
  verdictOf,
} from './model.ts';
import { useHour } from './Parts.tsx';
import { usePlace, useSpots } from './usePlace.ts';
import './sheet.css';

interface Side {
  readonly point: LatLon;
  readonly name: string;
  readonly value: PointForecast;
  readonly current: boolean;
  readonly hour: ReturnType<typeof hourAt>;
  readonly verdict: Verdict;
}
interface Row {
  readonly key: string;
  readonly label: string;
  readonly cell: (s: Side) => ReactNode;
}

/** Two places at the same hour. It says which is better only when both may be recommended and the gap is clear. */
export const CompareSheet: CompareSheetComponent = ({ points: [p, q] }) => {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  const time = useHour();
  const now = useApp((s) => s.now);
  const you = useApp((s) => s.userLocation);
  const a = usePlace(p);
  const b = usePlace(q);
  const spots = useSpots();
  const favourites = useFavourites();

  const nameOf = (point: LatLon, n: number): string => {
    const saved =
      favourites && !('code' in favourites)
        ? favourites.find((x) => distanceKm(x, point) < SAME_SPOT_KM)
        : undefined;
    const spot = spots && spotAt(spots, point);
    return saved?.name ?? (spot ? spotName(spot.spot, i18n) : t('sheet.compare.point', { n }));
  };
  const names = [nameOf(p, 1), nameOf(q, 2)] as const;
  for (const [i, side] of [a, b].entries())
    if (side.state.status === 'error')
      return (
        <>
          <h3 className="sheet-pick-title">{names[i]}</h3>
          <ErrorNote
            code={side.state.error.code}
            {...(side.state.error.retryable ? { onRetry: side.retry } : {})}
          />
        </>
      );
  if (a.state.status !== 'ready' || b.state.status !== 'ready')
    return (
      <Loading>
        <div className="sheet-waiting">
          <Skeleton height="40px" />
          <Skeleton height="240px" />
        </div>
      </Loading>
    );
  const side = (point: LatLon, name: string, value: PointForecast, current: boolean): Side => {
    const hour = hourAt(value.hours, time);
    return { point, name, value, current, hour, verdict: verdictOf(hour, current) };
  };
  const x = side(p, names[0], a.state.value, a.current);
  const y = side(q, names[1], b.state.value, b.current);
  const sides = [x, y];
  const result = compareVerdicts(x.verdict, y.verdict);
  const none = t('sheet.readings.noData');
  const at = time === floorHour(now) ? now : time;
  const show = (v: number | null | undefined, format: (v: number) => string) =>
    v === null || v === undefined ? none : format(v);

  const rows: readonly Row[] = [
    { key: 'index', label: t('sheet.compare.index'), cell: ({ verdict: v }) => <Index verdict={v} /> },
    {
      key: 'safety',
      label: t('sheet.compare.safety'),
      cell: ({ verdict: v }) => ('safety' in v ? t(levelKey(v.safety.level)) : none),
    },
    {
      key: 'confidence',
      label: t('sheet.compare.confidence'),
      cell: ({ verdict: v }) => {
        const shown = shownResult(v);
        return shown ? t(`ui.confidence.word.${shown.confidence.band}`) : '–';
      },
    },
    {
      key: 'waves',
      label: t('sheet.readings.waves'),
      cell: ({ hour }) => show(hour?.shown.waveHeightM, f.height),
    },
    { key: 'wind', label: t('sheet.readings.wind'), cell: ({ hour }) => show(hour?.shown.windMs, f.speed) },
    {
      key: 'gust',
      label: t('sheet.readings.gustShort'),
      cell: ({ hour }) => show(hour?.shown.gustMs, f.speed),
    },
    {
      key: 'temperature',
      label: t('sheet.readings.temperature'),
      cell: ({ hour }) => show(hour?.shown.seaTemperatureC, f.temperature),
    },
    {
      key: 'depth',
      label: t('sheet.compare.depth'),
      cell: ({ hour, value }) => {
        const depth = depthAt(hour, value);
        return depth === null ? none : t('sheet.readings.approx', { value: f.depth(depth) });
      },
    },
    {
      key: 'tide',
      label: t('sheet.compare.tide'),
      cell: ({ value }) => {
        const m = value.tides && tideAt(value.tides, at);
        return m ? `${f.height(m.level.height)}, ${t(`chart.tide.phase.${m.phase}`)}` : none;
      },
    },
    {
      key: 'window',
      label: t('sheet.compare.window'),
      cell: ({ value, current }) => {
        if (current && value.windows.kind === 'flat') return t('sheet.compare.flat');
        const w =
          current && value.windows.kind === 'windows'
            ? value.windows.windows.find((one) => one.end > now)
            : undefined;
        return w ? `${f.dayShort(w.start)}, ${f.window(w.start, w.end)}` : t('sheet.compare.noWindow');
      },
    },
    ...(you
      ? [
          {
            key: 'distance',
            label: t('sheet.compare.distance'),
            cell: ({ point }: Side) => f.distance(distanceKm(you, point)),
          },
        ]
      : []),
  ];
  const blocked = sides.filter((s) => s.verdict.kind !== 'open');
  const summary =
    result === 'none'
      ? blocked.length === 1
        ? t('sheet.compare.oneBlocked', { name: blocked[0]!.name })
        : t('sheet.compare.noVerdict')
      : result === 'equal'
        ? t('sheet.compare.equal')
        : t('sheet.compare.better', { name: names[result] });
  return (
    <div className="sheet">
      <SheetHead detail={`${x.name} · ${y.name}`} />
      <Notice {...(result === 'none' ? { tone: 'caution' as const } : {})}>{summary}</Notice>
      <table className="sheet-compare">
        <caption>{t('sheet.compare.caption', { time: f.clock(time), day: f.day(time) })}</caption>
        <thead>
          <tr>
            <th scope="col">{t('sheet.compare.what')}</th>
            <th scope="col">{x.name}</th>
            <th scope="col">{y.name}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key}>
              <th scope="row">{r.label}</th>
              <td>{r.cell(x)}</td>
              <td>{r.cell(y)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="sheet-small">{t('sheet.readings.depthNote')}.</p>
      <div className="sheet-actions">
        {sides.map((s) => (
          <Button
            key={s.point.lat + s.point.lon}
            onClick={() => useApp.getState().openPanel({ kind: 'place', point: s.point, name: s.name })}
          >
            {t('sheet.compare.open', { name: s.name })}
          </Button>
        ))}
      </div>
    </div>
  );
};

function Index({ verdict }: { readonly verdict: Verdict }) {
  const shown = shownResult(verdict);
  return (
    <ScoreBadge
      blocked={verdict.kind === 'danger' || (verdict.kind === 'blocked' && shown === null)}
      score={shown?.score ?? null}
      band={shown?.confidence.band ?? null}
    />
  );
}
