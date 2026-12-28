import { retryNow } from '../score/store.ts';
import { DEFAULT_SETTINGS, MINUTE, appError, err, utcMs } from '@marea/shared';
import {
  type DataClient,
  type DeviceStore,
  type OfflineAreas,
  type ScoreClient,
  type Services,
} from '../contracts.ts';
import { createDataClient } from '../data/index.ts';
// Not from its index: that would bring its screens into the first download.
import { createDeviceStore } from '../offline/device.ts';
import { registerServiceWorker } from '../offline/register.ts';
import { createScoreClient } from '../score/index.ts';
import { startInstall } from './install.ts';
import { persistSettings } from './persist.ts';
import { parseRoute, startRouter } from './router.ts';
import { appPath } from './site.ts';
import { useApp } from './store.ts';
import { applyLook, onSystemTheme } from './theme.ts';

const broken = () => Promise.resolve(err(appError('internal')));
const blocked = () => Promise.resolve(err(appError('storageUnavailable')));
/** Stand-ins for a part that could not even be created. The screen then says what is missing; it is never blank. */
const noData: DataClient = {
  meta: broken, forecast: broken, forecastBytes: broken, groundBytes: broken, tides: broken, warnings: broken,
  satellite: broken, spots: broken, gazetteer: broken, speciesRecords: broken, geocode: broken,
}; // prettier-ignore
const noScore: ScoreClient = {
  watchGrid: (_request, _onFrame, onError) => {
    onError(appError('internal'));
    return () => undefined;
  },
  recycle: () => undefined,
  point: broken,
  snapshotAt: broken,
  rank: broken,
};
const noDevice: DeviceStore = {
  readSettings: () => DEFAULT_SETTINGS,
  writeSettings: () => err(appError('storageUnavailable')),
  favourites: blocked, saveFavourite: blocked, removeFavourite: blocked, catches: blocked, saveCatch: blocked,
  removeCatch: blocked, photo: blocked, exportCatches: blocked, importCatches: blocked,
  subscribe: () => () => undefined,
}; // prettier-ignore
/** Its code arrives with the first use: nobody saves an area in the first second. */
let loading: Promise<OfflineAreas> | undefined;
const loadAreas = () => (loading ??= import('../offline/areas.ts').then((m) => m.createOfflineAreas()));
const areas: OfflineAreas = {
  estimate: async (...args) => (await loadAreas()).estimate(...args),
  save: async (...args) => (await loadAreas()).save(...args),
  list: async () => (await loadAreas()).list(),
  remove: async (id) => (await loadAreas()).remove(id),
};

function attempt<T>(create: () => T, instead: T): T {
  try {
    return create();
  } catch (e) {
    console.warn('A part of Marea did not start', e);
    return instead;
  }
}

export interface ShellEvents {
  readonly onUpdate: (apply: () => void) => void;
  readonly onStorageFailure: () => void;
}

/** Everything that happens once, before the first render. */
export function start(events: ShellEvents): Services {
  const data = attempt(createDataClient, noData);
  const services: Services = {
    data,
    score: attempt(() => createScoreClient(data), noScore),
    device: attempt(createDeviceStore, noDevice),
    areas,
  };

  const saved = services.device.readSettings();
  const { view, panel, ...link } = parseRoute(appPath(location.pathname), location.search);
  const app = useApp.getState();
  app.restore(saved, link);
  if (panel.kind !== 'home') useApp.getState().openPanel(panel);
  useApp.getState().navigate(view);

  const look = () => applyLook(useApp.getState().settings);
  look();
  useApp.subscribe((s) => s.settings, look);
  onSystemTheme(look);
  persistSettings(saved, services.device, events.onStorageFailure);
  startRouter();
  startClock();
  startMeta(data);
  startInstall();
  attempt(() => void registerServiceWorker(events.onUpdate).catch(() => undefined), undefined);
  return services;
}

/** `navigator.onLine` only knows about the cable, but it is right when it says "no". */
function startClock(): void {
  const tick = () => useApp.getState().tick(utcMs(Date.now()));
  setInterval(tick, MINUTE);
  // A phone that wakes up must not show an old answer as good, not even for a second.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') tick();
  });
  addEventListener('pageshow', tick);
  addEventListener('online', () => {
    retryNow();
    useApp.getState().setOnline(true);
  });
  addEventListener('offline', () => useApp.getState().setOnline(false));
}

function startMeta(data: DataClient): void {
  let wait = 2000;
  const ask = async () => {
    const r = await data.meta();
    if (r.ok) useApp.getState().setMeta(r.value);
    else if (r.error.retryable && useApp.getState().meta === null) {
      setTimeout(() => void ask(), wait);
      wait = Math.min(wait * 2, 5 * MINUTE);
    }
  };
  void ask();
  useApp.subscribe(
    (s) => s.online,
    (online) => {
      if (online && useApp.getState().meta === null) void ask();
    },
  );
}
