import { type LatLon, type SharedView, decodeView, encodeView, floorHour } from '@marea/shared';
import { type AppState, type Panel, type View } from '../contracts.ts';
import { backWasForDialog, forgetDialogs, inDialogEntry } from '../ui/back.ts';
import { appPath, sitePath } from './site.ts';
import { useApp } from './store.ts';

/**
 * The address says what is open, so that Back, reloading and sharing work:
 *
 *   /?p=43.7300,-7.4800&t=2026-12-27T16&s=lubina&m=shore   a place (packages/shared/src/link.ts)
 *   /zonas, /zonas/semana                                  the ranking
 *   /comparar?p=…&q=…                                      two places
 *   /capturas, /ajustes, /acerca                           the other screens
 *
 * The hour is written only when it is not the current one: a page left open must not come back asking for an
 * hour that is over.
 */
export interface Route extends SharedView {
  readonly view: View;
  readonly panel: Panel;
}
const VIEW_PATH: Record<Exclude<View, 'map'>, string> = {
  log: '/capturas',
  settings: '/ajustes',
  about: '/acerca',
};

const second = (search: string): LatLon | undefined => {
  const q = new URLSearchParams(search).get('q');
  return q === null ? undefined : decodeView(`?p=${encodeURIComponent(q)}`).point;
};
const same = (a: LatLon, b: LatLon) => a.lat === b.lat && a.lon === b.lon;

export function parseRoute(pathname: string, search: string): Route {
  const shared = decodeView(search);
  const path = pathname.replace(/\/+$/, '') || '/';
  const view = (Object.keys(VIEW_PATH) as (keyof typeof VIEW_PATH)[]).find((v) => VIEW_PATH[v] === path);
  if (view) return { ...shared, view, panel: { kind: 'home' } };
  if (path === '/zonas' || path === '/zonas/semana')
    return { ...shared, view: 'map', panel: { kind: 'ranking', period: path === '/zonas' ? 'now' : 'week' } };
  const other = path === '/comparar' ? second(search) : undefined;
  if (shared.point && other)
    return { ...shared, view: 'map', panel: { kind: 'compare', points: [shared.point, other] } };
  // Anything else opens the app, never an error page.
  return {
    ...shared,
    view: 'map',
    panel: shared.point ? { kind: 'place', point: shared.point, name: null } : { kind: 'home' },
  };
}

type Addressed = Pick<AppState, 'view' | 'panel' | 'settings' | 'time' | 'linkTime' | 'now'>;
export function addressOf(s: Addressed): string {
  if (s.view !== 'map') return VIEW_PATH[s.view];
  // While the notice about the hour of a link is up, the address keeps the hour that was asked for.
  const time = s.linkTime ?? (floorHour(s.time) === floorHour(s.now) ? undefined : s.time);
  const view = (point?: LatLon): string =>
    encodeView({
      ...(point ? { point } : {}),
      ...(time === undefined ? {} : { time }),
      // Before the first choice there is nothing to share, and a link with a species counts as a choice.
      ...(point && s.settings.speciesChosen ? { species: s.settings.species } : {}),
      ...(point && s.settings.mode ? { mode: s.settings.mode } : {}),
    });
  switch (s.panel.kind) {
    case 'home':
      return `/${view()}`;
    case 'ranking':
      return `${s.panel.period === 'now' ? '/zonas' : '/zonas/semana'}${view()}`;
    case 'place':
      return `/${view(s.panel.point)}`;
    case 'compare': {
      const [a, b] = s.panel.points;
      return `/comparar${view(a)}&q=${b.lat.toFixed(4)},${b.lon.toFixed(4)}`;
    }
  }
}

const samePanel = (a: Panel, b: Panel): boolean => {
  if (a.kind === 'place' && b.kind === 'place') return same(a.point, b.point);
  if (a.kind === 'ranking' && b.kind === 'ranking') return a.period === b.period;
  if (a.kind === 'compare' && b.kind === 'compare')
    return same(a.points[0], b.points[0]) && same(a.points[1], b.points[1]);
  return a.kind === b.kind;
};

/** Keeps the address and the store equal, both ways. Returns the stop function. */
export function startRouter(): () => void {
  forgetDialogs();
  let fromHistory = false;
  const write = (push: boolean) => {
    const next = sitePath(addressOf(useApp.getState()));
    if (next === location.pathname + location.search) return;
    if (push && !inDialogEntry()) history.pushState(null, '', next);
    else history.replaceState(push ? null : history.state, '', next);
  };
  const stops = [
    // Opening something is a step that Back undoes.
    useApp.subscribe(
      (s) => ({ view: s.view, panel: s.panel }),
      () => write(!fromHistory),
      { equalityFn: (a, b) => a.view === b.view && samePanel(a.panel, b.panel) },
    ),
    // Choosing another hour or species is not: nobody wants to press Back forty times.
    useApp.subscribe(
      (s) =>
        s.scrubbing
          ? null
          : `${s.time} ${s.linkTime} ${s.settings.species} ${s.settings.mode} ${s.settings.speciesChosen}`,
      (key) => {
        if (key !== null && !fromHistory) write(false);
      },
    ),
  ];
  const onPop = () => {
    if (backWasForDialog()) return;
    const route = parseRoute(appPath(location.pathname), location.search);
    const s = useApp.getState();
    fromHistory = true;
    if (!samePanel(route.panel, s.panel)) s.openPanel(route.panel);
    s.navigate(route.view);
    if (route.time !== undefined) {
      s.setTime(route.time, false);
      // Like a shared link: when that hour is over, the screen says so instead of moving it in silence.
      if (useApp.getState().time !== route.time) useApp.setState({ linkTime: route.time });
    }
    const { point } = route;
    if (point && route.panel.kind === 'place') s.flyTo(point);
    fromHistory = false;
  };
  addEventListener('popstate', onPop);
  return () => {
    for (const stop of stops) stop();
    removeEventListener('popstate', onPop);
  };
}
