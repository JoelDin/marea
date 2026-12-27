/**
 * Never runs: `tsc` checks it. One small caller per web contract, from the side of whoever uses it. If a frozen
 * type cannot do the job, this file stops compiling.
 */
import {
  type CatchEntry,
  type HomeAnswer,
  type LatLon,
  type MapLayer,
  type SpotWithGround,
  MIN_ENTRIES_FOR_INSIGHTS,
  distanceKm,
  isCurrent,
  msg,
  packFlags,
} from '@marea/shared';
import { type ReactNode, useState } from 'react';
import { distanceOrigin, linkNotice, scoreQuery } from './app/selectors.ts';
import { useApp } from './app/store.ts';
import {
  type DeviceStore,
  type MapViewComponent,
  type OfflineAreas,
  type PointForecast,
  type ScoreLayer,
  type Services,
  type SheetPosition,
} from './contracts.ts';
import { HomePanel, RankingPanel } from './home/index.ts';
import { useI18n } from './i18n/index.ts';
import { CatchFormHost, LogView, openCatchForm } from './log/index.ts';
import { MapView, Search } from './map/index.ts';
import { AlertsHost, createDeviceStore, createOfflineAreas } from './offline/index.ts';
import { createDataClient } from './data/index.ts';
import { createScoreClient } from './score/index.ts';
import { snapshotOf } from './score/snapshot.ts';
import { CompareSheet, PlaceSheet, TideCurve } from './sheet/index.ts';
import { Icon, Sheet } from './ui/index.tsx';

/** B7: builds the services and mounts every part. */
export function shellCaller(): Services {
  const data = createDataClient();
  return { data, score: createScoreClient(data), device: createDeviceStore(), areas: createOfflineAreas() };
}
export function ShellCaller(): ReactNode {
  const panel = useApp((s) => s.panel);
  const notice = linkNotice(useApp());
  const [position, setPosition] = useState<SheetPosition>('half');
  const { ref } = useI18n();
  return (
    <>
      <MapView bottomInset={120} />
      <Search onChoose={(point) => useApp.getState().openPanel({ kind: 'place', point, name: null })} />
      {notice && <p>{notice.status}</p>}
      <Sheet title={ref(msg('app.title'))} position={position} onPosition={setPosition}>
        {panel.kind === 'home' && <HomePanel />}
        {panel.kind === 'ranking' && <RankingPanel period={panel.period} />}
        {panel.kind === 'place' && <PlaceSheet point={panel.point} name={panel.name} />}
        {panel.kind === 'compare' && <CompareSheet points={panel.points} />}
      </Sheet>
      <LogView />
      <CatchFormHost />
      <AlertsHost />
      <Icon name="tideRising" />
    </>
  );
}

/** B8: the answer, its age, its ties and the danger screen. */
export async function homeCaller(services: Services): Promise<ReactNode> {
  const state = useApp.getState();
  const from = distanceOrigin(state);
  const r = await services.score.rank({
    query: scoreQuery(state), outlookAt: from.point, from, maxDistanceKm: state.settings.maxDistanceKm,
    period: 'week',
  }); // prettier-ignore
  if (!r.ok) return r.error.code;
  const { ranked, groupSizes, answer } = r.value.value;
  if (!answer || !isCurrent(r.value.value, state.now)) return 'old';
  const text = (a: HomeAnswer): ReactNode => {
    switch (a.kind) {
      case 'go':
        return `${a.spot.id} ${a.window.score} ${a.window.safety.level} ${a.equivalentSpots}`;
      case 'flat':
        return `${a.level} ${a.equivalentSpots}`;
      case 'noSafeWindow':
        return a.lessExposed.map((p) => `${p.name} ${p.distanceKm} ${p.exposure}`);
      case 'nothingSuitable':
        return a.blocked.join();
      case 'noSpots':
        return from.kind;
    }
  };
  const caution = ranked.filter((s) => s.recommendation.safety.level === 'caution').length;
  return [text(answer), caution, groupSizes[(ranked[0]?.tieGroup ?? 1) - 1]];
}

/** B5: every number on the sheet, with its cell and age, and the catch button. */
export async function sheetCaller(services: Services, point: LatLon): Promise<ReactNode> {
  const state = useApp.getState();
  const r = await services.score.point(point, scoreQuery(state));
  if (!r.ok) return r.error.code;
  const f: PointForecast = r.value.value;
  const hour = f.hours.find((h) => h.t === state.time);
  if (!hour) return null;
  const { gustMs, pressureHpa, currentTowards, swellHeightM, airTemperatureC } = hour.shown;
  const waves = f.provenance.waves;
  const best = hour.verdicts[0];
  const cause = best?.recommendation.safety.reasons[0]?.decidedBy;
  const records = await services.data.speciesRecords();
  openCatchForm({ point, placeName: null, conditions: snapshotOf(hour, f) });
  return [
    gustMs, pressureHpa, currentTowards, swellHeightM, airTemperatureC, f.ground.depth, f.ground.seabed,
    waves && `${waves.distanceKm} ${waves.fetchedAt} ${waves.acrossLand}`,
    cause?.cell && `${cause.value} ${cause.limit} ${cause.cell.lat}`,
    best?.result.kind === 'scored' && best.result.factors.filter((x) => x.limiting).length,
    records.ok && records.value.cells.length,
    f.tides && <TideCurve key="t" series={f.tides} from={hour.t} to={hour.t} now={state.now} time={state.time} />,
  ]; // prettier-ignore
}

/** B4: names for the search box, real cells for the arrows, frames to textures. */
export async function mapCaller(services: Services, layer: ScoreLayer): Promise<() => void> {
  const state = useApp.getState();
  const names = await services.data.gazetteer();
  const recent = state.settings.recentSearches.map((s) => s.name);
  const tile = await services.data.forecast('f_87_-15');
  const cells = tile.ok ? tile.value.value.header.groups.waves.sources : [];
  const arrows = new Map(cells.flatMap((c) => (c ? [[`${c.lat} ${c.lon}`, c] as const] : [])));
  const on: readonly MapLayer[] = state.settings.layers;
  void [names, recent, arrows.size, on.includes('depth'), state.meta?.basemapTiles, packFlags];
  return services.score.watchGrid(
    {
      view: { west: -8, south: 43, east: -7, north: 44 }, zoom: 10, quality: 'draft', query: scoreQuery(state),
      around: state.time,
    }, // prettier-ignore
    (frame) => {
      layer.upload(frame);
      services.score.recycle(frame);
    },
    () => undefined,
  );
}
export const mapStub: MapViewComponent = () => null;

/** B6: a catch written later, a blank day, insights and an area. */
export async function logCaller(services: Services, device: DeviceStore, areas: OfflineAreas) {
  const state = useApp.getState();
  const caughtAt = state.time;
  const then = await services.score.snapshotAt(state.openingPoint, scoreQuery(state), caughtAt);
  const blank: CatchEntry = {
    id: crypto.randomUUID(), outcome: 'blank', caughtAt, createdAt: state.now, updatedAt: state.now, species: null,
    otherSpecies: null, lengthCm: null, weightKg: null, released: false, mode: 'shore', method: null, point: null,
    placeName: null, notes: '', photoIds: [], conditions: then.ok ? then.value : null,
  }; // prettier-ignore
  await device.saveCatch(blank, new Map());
  const all = await device.catches();
  const area = await areas.estimate({ west: -8, south: 43, east: -7, north: 44 });
  return [all.ok && all.value.length >= MIN_ENTRIES_FOR_INSIGHTS, area.ok && area.value.bytes];
}

/** B1: joins the spot files; the ranking then needs no ground tiles. */
export async function spotsCaller(services: Services, from: LatLon): Promise<readonly SpotWithGround[]> {
  const r = await services.data.spots();
  return r.ok ? r.value.filter((s) => s.ground.exposure > 0.1 && distanceKm(from, s.spot) < 30) : [];
}
