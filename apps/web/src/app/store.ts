import {
  DEFAULT_SETTINGS,
  HORIZON_HOURS,
  type UtcMs,
  addHours,
  clamp,
  floorHour,
  utcMs,
} from '@marea/shared';
import { create } from 'zustand';
import { subscribeWithSelector } from 'zustand/middleware';
import { type AppStore } from '../contracts.ts';

/** Keeps the shown time inside the forecast the app offers. */
const withinHorizon = (t: UtcMs, now: UtcMs): UtcMs =>
  utcMs(clamp(t, floorHour(now), addHours(floorHour(now), HORIZON_HOURS - 1)));

const start = utcMs(Date.now());
/**
 * The only global state. Read it with a selector in components; animation code uses `useApp.subscribe` so
 * that dragging the scrubber does not render React. Loaded data does not live here but in the data client.
 */
export const useApp = create<AppStore>()(
  subscribeWithSelector((set) => ({
    meta: null,
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    now: start,
    time: floorHour(start),
    scrubbing: false,
    view: 'map',
    panel: { kind: 'home' },
    settings: DEFAULT_SETTINGS,
    userLocation: null,
    openingPoint: DEFAULT_SETTINGS.lastPoint,
    linkTime: null,
    cameraTarget: null,

    setMeta: (meta) =>
      set((s) => {
        const now = meta.fixedNow ?? s.now;
        // The clock may jump to the frozen one: a time nobody chose must follow it.
        const wanted = s.linkTime ?? (s.meta === null ? floorHour(now) : s.time);
        return { meta, now, time: withinHorizon(wanted, now) };
      }),
    restore: (saved, link) =>
      set((s) => {
        const settings = {
          ...saved,
          ...(link.species ? { species: link.species, speciesChosen: true } : {}),
          ...(link.mode ? { mode: link.mode } : {}),
          ...(link.point ? { lastPoint: link.point } : {}),
        };
        return {
          settings,
          openingPoint: settings.lastPoint,
          panel: link.point ? { kind: 'place', point: link.point, name: null } : s.panel,
          linkTime: link.time ?? null,
          time: withinHorizon(link.time ?? s.time, s.now),
        };
      }),
    setOnline: (online) => set({ online }),
    tick: (t) =>
      set((s) => {
        const now = s.meta?.fixedNow ?? t;
        // Whoever looks at the present stays in it, also when the device corrects its clock backwards.
        const time = s.time === floorHour(s.now) ? floorHour(now) : withinHorizon(s.time, now);
        return { now, time };
      }),
    setTime: (time, scrubbing) =>
      set((s) => ({ time: withinHorizon(time, s.now), scrubbing, linkTime: null })),
    navigate: (view) => set({ view }),
    openPanel: (panel) => set({ panel, view: 'map' }),
    updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),
    setUserLocation: (userLocation) => set({ userLocation }),
    flyTo: (point, zoom) => set({ cameraTarget: zoom === undefined ? { point } : { point, zoom } }),
    cameraDone: () => set({ cameraTarget: null }),
  })),
);
