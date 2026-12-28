import {
  type LatLon,
  type Place,
  type RankedSpot,
  type SpotWithGround,
  type UtcMs,
  floorHour,
  toCivilDate,
} from '@marea/shared';
import { scoringConfig } from '@marea/config';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { distanceOrigin, scoreQuery } from '../../app/selectors.ts';
import { useServices } from '../../app/services.ts';
import { spotName } from '../../app/spotName.ts';
import { useApp } from '../../app/store.ts';
import { useFormat, useI18n } from '../../i18n/index.ts';
import { openReading, useOpenPlace } from '../../score/openPlace.ts';
import { useProposal } from '../../score/proposal.ts';
import { Icon, shownScore, useLayout } from '../../ui/index.tsx';
import { type MapEngine } from '../engine/engine.ts';
import { patchMap, useMap } from '../engine/state.ts';
import { useHand } from '../dock/hand.ts';
import { KindDrawing, kindOf } from './kinds.tsx';
import { useLocate } from './locate.ts';
import {
  type Mark,
  type Placed,
  type Box,
  type SpotPlace,
  chooseMarks,
  hits,
  layout,
  samePlace,
  tiles,
} from './marks.ts';

function useSpots(): readonly SpotWithGround[] {
  const { data } = useServices();
  const online = useApp((s) => s.online);
  const [spots, setSpots] = useState<readonly SpotWithGround[]>([]);
  useEffect(() => {
    let live = true;
    void data.spots().then((r) => live && r.ok && setSpots(r.value));
    return () => void (live = false);
  }, [data, online]);
  return spots;
}
/** Kind of the named places that the spots were made from. */
function usePlaceKinds(): ReadonlyMap<string, Place['kind']> {
  const { data } = useServices();
  const [kinds, setKinds] = useState<ReadonlyMap<string, Place['kind']>>(new Map());
  const online = useApp((s) => s.online);
  useEffect(() => {
    let live = true;
    void data
      .gazetteer()
      .then((r) => live && r.ok && setKinds(new Map(r.value.places.map((p) => [p.id, p.kind]))));
    return () => void (live = false);
  }, [data, online]);
  return kinds;
}
function useFavouritePoints(): readonly LatLon[] {
  const { device } = useServices();
  const [points, setPoints] = useState<readonly LatLon[]>([]);
  useEffect(() => {
    let live = true;
    const read = () => void device.favourites().then((r) => live && r.ok && setPoints(r.value));
    read();
    const off = device.subscribe(read);
    return () => {
      live = false;
      off();
    };
  }, [device]);
  return points;
}
/** The list of the present hour, so that map and list give the same numbers. */
function useRankingNow(): readonly RankedSpot[] | null {
  const { score } = useServices();
  const [found, setFound] = useState<{ readonly key: string; readonly ranked: readonly RankedSpot[] } | null>(
    null,
  );
  const key = useApp((s) => {
    const q = scoreQuery(s);
    const { point } = distanceOrigin(s);
    const place = `${point.lat} ${point.lon} ${s.settings.maxDistanceKm}`;
    return `${q.species} ${q.mode} ${q.methods.join()} ${floorHour(s.now)} ${place}`;
  });
  useEffect(() => {
    const abort = new AbortController();
    const app = useApp.getState();
    const from = distanceOrigin(app);
    void score
      .rank(
        {
          query: scoreQuery(app),
          outlookAt: from.point,
          from,
          maxDistanceKm: app.settings.maxDistanceKm,
          period: 'now',
        },
        abort.signal,
      )
      .then((r) => {
        if (!abort.signal.aborted && r.ok) setFound({ key, ranked: r.value.value.ranked });
      });
    return () => abort.abort();
  }, [score, key]);
  return found?.key === key ? found.ranked : null;
}

const HALF_HOUR = 1_800_000;
/** While the hand moves, marks follow at most this often: more would only flicker, and slow down the tint. */
const MARKS_EVERY_MS = 120;
/**
 * The time the marks speak about. It changes every half hour, which is enough: the nearer hour gives the index
 * and both give the safety. At rest it is always the exact time.
 */
function useMarkTime(): UtcMs {
  const [time, setTime] = useState(() => useApp.getState().time);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let last = 0;
    let shown = useApp.getState().time;
    const update = () => {
      timer = undefined;
      last = performance.now();
      const { time: t, scrubbing } = useApp.getState();
      if (scrubbing && Math.floor(t / HALF_HOUR) === Math.floor(shown / HALF_HOUR)) return;
      setTime((shown = t));
    };
    const later = () =>
      (timer ??= setTimeout(update, Math.max(0, last + MARKS_EVERY_MS - performance.now())));
    const off = [useApp.subscribe((s) => s.time, later), useApp.subscribe((s) => s.scrubbing, later)];
    return () => {
      clearTimeout(timer);
      off.forEach((x) => x());
    };
  }, []);
  return time;
}

interface Covered {
  readonly panels: readonly Box[];
  /** Apart from the others: it makes way for the chosen spot and for that of the plate. */
  readonly legend: Box | null;
}
/** What floats over the map. A mark under a panel cannot be read nor pressed. */
function coveredBoxes(canvas: HTMLElement): Covered {
  const { left, top } = canvas.getBoundingClientRect();
  const floating = canvas
    .closest('.app-main')
    ?.querySelectorAll('.map-foot-end > *, .map-staff, .map-staff-flag, .app-controls > *, .app-top');
  const box = (el: Element): Box => {
    const r = el.getBoundingClientRect();
    return { x0: r.left - left, x1: r.right - left, y0: r.top - top, y1: r.bottom - top };
  };
  const legend = canvas.closest('.app-main')?.querySelector('.map-legend');
  return { panels: [...(floating ?? [])].map(box), legend: legend ? box(legend) : null };
}

/** Where the panels are, measured once they have settled: some appear or grow after their data arrives. */
function useCovered(engine: MapEngine, bottomInset: number): Covered {
  const [boxes, setBoxes] = useState<Covered>({ panels: [], legend: null });
  // Panels move with the sheet, the view, the layers and the tide, and not while the hand moves.
  const layers = useApp((s) => s.settings.layers);
  const moment = useApp((s) => (s.scrubbing ? null : s.time));
  const series = useHand((s) => s.series);
  const view = useMap((s) => `${s.zoom} ${s.centre.lat} ${s.centre.lon} ${s.status}`);
  const frames = useMap((s) => (moment === null ? null : s.frames));
  useEffect(() => {
    if (moment === null) return;
    const measure = () => {
      const next = coveredBoxes(engine.map.getContainer());
      setBoxes((old) => (JSON.stringify(old) === JSON.stringify(next) ? old : next));
    };
    const timers = [60, 500].map((ms) => setTimeout(measure, ms));
    return () => timers.forEach(clearTimeout);
  }, [engine, bottomInset, layers, moment, series, view, frames]);
  return boxes;
}

/** Side of the invisible squares that keep the names of the map out of a place: that of the image `blank`. */
const BLANK = 34;
/** Farther out the harbours of a whole ría fall on one another. */
const HARBOUR_ZOOM = 9;

/** Marks of the spots as buttons over the canvas. React decides which; moving the map only shifts them. */
export function Markers({
  engine,
  bottomInset,
}: {
  readonly engine: MapEngine;
  readonly bottomInset: number;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const f = useFormat();
  const phone = useLayout() === 'phone';
  const box = useRef<HTMLDivElement>(null);
  const spots = useSpots();
  const kinds = usePlaceKinds();
  const favourites = useFavouritePoints();
  const ranking = useRankingNow();
  const mode = useApp((s) => s.settings.mode ?? 'shore');
  const panelPoint = useApp((s) => (s.panel.kind === 'place' ? s.panel.point : null));
  const user = useApp((s) => s.userLocation);
  const accuracy = useLocate((s) => s.accuracy);
  const time = useMarkTime();
  const isNow = useApp((s) => floorHour(time) === floorHour(s.now));
  const frames = useMap((s) => s.frames);
  const zoom = useMap((s) => s.zoom);
  const centre = useMap((s) => s.centre);

  const places = useMemo(
    () =>
      spots
        .filter((x) => x.spot.mode === mode)
        .map(({ spot }): SpotPlace => {
          const point = { lat: spot.lat, lon: spot.lon };
          const favourite = favourites.some((p) => samePlace(p, point));
          const placeId = spot.label.kind === 'place' ? spot.label.placeId : null;
          const kind = kindOf(spot, kinds.get(placeId ?? ''));
          return { id: spot.id, point, name: spotName(spot, i18n), favourite, kind, placeId };
        }),
    [spots, mode, favourites, kinds, i18n],
  );
  // A favourite or a kind that arrives later moves no spot: the frames stay read.
  const points = useMemo(
    () => new Map(spots.filter((x) => x.spot.mode === mode).map(({ spot }) => [spot.id, spot])),
    [spots, mode],
  );
  useEffect(() => {
    engine.spots.setSpots(points);
    engine.reread();
  }, [engine, points]);

  const proposed = useProposal((s) => s.proposal);
  const today = useApp((s) => toCivilDate(s.now));
  const proposal = useMemo(() => {
    if (!proposed) return null;
    const { start = null, end = null } = proposed.window ?? {};
    const day = start === null || toCivilDate(start) === today ? t('map.today') : f.dayShort(start);
    const hours = start !== null && end !== null ? f.window(start, end) : '';
    const { score = null, low = false } = proposed.window ?? {};
    return { id: proposed.spot.id, start, end, hours: t('map.mark.later', { day, hours }), score, low };
  }, [proposed, today, t, f]);

  const boxes = useCovered(engine, bottomInset);
  const open = useOpenPlace();
  const { placed, covered, yields } = useMemo(() => {
    // New frames and a new view say when to look again.
    void frames;
    const marks = chooseMarks({
      spots: places,
      index: engine.spots,
      time,
      centre,
      ranking: isNow ? ranking : null,
      chosen: panelPoint,
      exact:
        open.forecast && panelPoint && open.point && samePlace(open.point, panelPoint)
          ? openReading(open.forecast, time)
          : null,
      proposal,
      lowConfidence: scoringConfig().confidence.bands.medium,
    });
    const { clientWidth: w, clientHeight: h } = engine.map.getContainer();
    const project = (p: LatLon) => engine.map.project([p.lon, p.lat]);
    const { panels, legend } = boxes;
    const under = (m: Mark): boolean => {
      const { x, y } = project(m.point);
      return legend !== null && hits(legend, { x0: x - 24, x1: x + 24, y0: y - 46, y1: y + 24 });
    };
    const yields = marks.some((m) => (m.chosen || m.best) && under(m));
    const covered = legend && !yields ? [...panels, legend] : panels;
    const placed: readonly Placed[] = layout(
      marks,
      project,
      { x0: 0, y0: 0, x1: w, y1: h - bottomInset },
      {
        max: phone ? 7 : 12,
        harbours: zoom < HARBOUR_ZOOM ? 0 : phone ? 8 : 20,
        names: zoom >= 11,
        covered,
        text: textScale(),
      },
    );
    return { placed, covered, yields };
  }, [
    engine,
    places,
    time,
    frames,
    zoom,
    centre,
    isNow,
    ranking,
    panelPoint,
    proposal,
    bottomInset,
    phone,
    boxes,
    open,
  ]);
  useEffect(() => patchMap({ legendYields: yields }), [yields]);
  useEffect(() => {
    // The names of the map are placed again in its worker: once the marks are still, not while the hand moves.
    const settled = setTimeout(() => {
      const { clientWidth, clientHeight } = engine.map.getContainer();
      const area = { x0: 0, y0: 0, x1: clientWidth, y1: clientHeight };
      const taken = [...covered, ...placed.flatMap((p) => p.room)];
      engine.keepClear(
        tiles(taken, area, BLANK).map((p) => engine.map.unproject([p.x, p.y])),
        // Their name is already beside their mark.
        placed.flatMap(({ mark, label }) => (label && mark.placeId && zoom >= 11 ? [mark.placeId] : [])),
      );
    }, 250);
    return () => clearTimeout(settled);
  }, [engine, placed, covered, zoom]);
  const tapped =
    panelPoint && !placed.some((p) => p.mark.chosen && samePlace(p.mark.point, panelPoint))
      ? panelPoint
      : null;

  // Follows the map without React: one transform per element.
  const place = useCallback(() => {
    for (const el of box.current?.children ?? []) {
      if (!(el instanceof HTMLElement)) continue;
      const [lon, lat] = [Number(el.dataset['lon']), Number(el.dataset['lat'])];
      const { x, y } = engine.map.project([lon, lat]);
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
      if (el.dataset['metres']) {
        const r =
          Number(el.dataset['metres']) /
          ((78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** engine.map.getZoom());
        el.style.setProperty('--ring', `${Math.max(0, r)}px`);
      }
    }
  }, [engine]);
  useEffect(() => {
    engine.map.on('move', place);
    engine.map.on('resize', place);
    return () => {
      engine.map.off('move', place);
      engine.map.off('resize', place);
    };
  }, [engine, place]);
  useEffect(place);

  return (
    <div className="map-marks" ref={box} role="group" aria-label={t('map.spots')}>
      {user && (
        <span
          className="map-me"
          data-lat={user.lat}
          data-lon={user.lon}
          data-metres={accuracy ?? undefined}
          role="img"
          aria-label={t('map.me')}
        />
      )}
      {tapped && (
        <span className="map-tapped" data-lat={tapped.lat} data-lon={tapped.lon} aria-hidden="true" />
      )}
      {placed.map(({ mark, label }) => (
        <button
          key={mark.id}
          type="button"
          className="map-mark"
          data-lat={mark.point.lat}
          data-lon={mark.point.lon}
          data-state={mark.safety}
          data-best={mark.best || undefined}
          data-later={mark.later !== null || undefined}
          data-low={mark.low || undefined}
          data-quiet={mark.quiet || undefined}
          data-chosen={mark.chosen || undefined}
          aria-current={mark.chosen || undefined}
          onClick={() => useApp.getState().openPanel({ kind: 'place', point: mark.point, name: mark.name })}
        >
          <span className="ui-hidden">{nameOf(mark, i18n)}</span>
          {mark.quiet ? (
            <KindDrawing kind="port" />
          ) : mark.safety === 'danger' ? (
            <Icon name="danger" size={32} />
          ) : (
            <i aria-hidden="true">
              {mark.best && mark.safety !== 'unknown' && (
                <svg viewBox="0 0 38 46">
                  <path d="M1.5 1.5h35v29.5L19 44.5 1.5 31z" />
                </svg>
              )}
              {mark.safety === 'unknown' ? (
                '?'
              ) : mark.later ? (
                <Icon name="clock" size={20} />
              ) : (
                <span>{mark.rank ?? (mark.kind && <KindDrawing kind={mark.kind} />)}</span>
              )}
            </i>
          )}
          {!mark.quiet &&
            mark.kind &&
            (mark.rank !== null || mark.later || mark.safety === 'danger' || mark.safety === 'unknown') && (
              <KindDrawing kind={mark.kind} />
            )}
          {mark.favourite && <Icon name="favouriteOn" size={14} />}
          {mark.safety === 'caution' && !mark.quiet && <Icon name="warning" size={14} />}
          {mark.safety === 'danger' && mark.quiet && <Icon name="danger" size={14} />}
          {label && (
            <span className="map-mark-label" data-side={label} aria-hidden="true">
              {mark.score !== null && <b>{shownScore(mark.score, mark.low ? 'low' : 'high')}</b>}
              {(zoom >= 11 || mark.chosen || mark.best) && (
                <span>
                  <span>{mark.name}</span>
                  {mark.later && <small>{mark.later}</small>}
                </span>
              )}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
/** Text size chosen on the device, against the usual one. */
const textScale = () => Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;

/** "Cabo o punta. 1.º, Cabo de San Cibrao, índice 81, confianza media" */
function nameOf(m: Mark, i18n: Pick<ReturnType<typeof useI18n>, 't'>): string {
  const parts = [stateOf(m, i18n)];
  if (m.kind) parts.unshift(i18n.t(`search.kind.${m.kind}`));
  if (m.later) parts.unshift(i18n.t('map.mark.proposal', { hours: m.later }));
  return parts.join('. ');
}
function stateOf(m: Mark, { t }: Pick<ReturnType<typeof useI18n>, 't'>): string {
  if (m.safety === 'danger') return t('map.mark.danger', { name: m.name });
  if (m.quiet && m.safety !== 'unknown') return m.allowed ? m.name : t('map.mark.notNow', { name: m.name });
  if (m.later && m.score === null) return m.name;
  if (m.safety === 'unknown' || m.score === null) return t('map.mark.unknown', { name: m.name });
  const params = {
    name: m.name,
    index: shownScore(m.score, m.low ? 'low' : 'high').replace('≈', ''),
    rank: m.rank ?? 0,
    confidence: t(m.low ? 'map.confidence.low' : 'map.confidence.enough'),
  };
  const text = t(m.rank === null ? 'map.mark.plain' : 'map.mark.ranked', params);
  return m.safety === 'caution' ? `${text}. ${t('map.safety.caution')}` : text;
}
