import { type ReactNode, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { type Panel } from '../contracts.ts';
import { HomePanel, RankingPanel } from '../home/index.ts';
import { useI18n } from '../i18n/index.ts';
import {
  Announcer,
  Boundary,
  Button,
  Dialog,
  ErrorNote,
  Loading,
  Notice,
  Plate,
  PlateAnswer,
  SafetyLine,
  Sheet,
  Skeleton,
  ToastHost,
  hasSidePanel,
  useLayout,
} from '../ui/index.tsx';
import { Bars, DemoStrip } from './Bars.tsx';
import { Controls } from './Controls.tsx';
import { HomeSlot } from './HomeSheet.tsx';
import {
  AboutView,
  AlertsHost,
  CatchFormHost,
  CompareSheet,
  ConnectionBar,
  ConnectionNote,
  FavouritesDialog,
  LayersDialog,
  LogView,
  MapView,
  MoreDialog,
  PlaceSheet,
  Search,
  SettingsView,
  SpeciesDialog,
} from './parts.tsx';
import { useShell } from './shell.ts';
import { useNightOffer } from './night.ts';
import { useOpenPlace } from '../score/openPlace.ts';
import { useApp } from './store.ts';
import { View } from './View.tsx';

/** A part that fails is replaced by a note in its own place. The plate is outside every one of these. */
function Part({ children, loading }: { readonly children: ReactNode; readonly loading?: ReactNode }) {
  return (
    <Boundary fallback={(retry) => <ErrorNote code="internal" onRetry={retry} />}>
      <Suspense fallback={loading ?? null}>{children}</Suspense>
    </Boundary>
  );
}
const lines = (
  <Loading>
    <Skeleton height="84px" width="40%" />
    <Skeleton height="20px" />
    <Skeleton height="20px" width="80%" />
    <Skeleton height="120px" />
  </Loading>
);

/** When the answer itself fails, the first line still speaks about safety, and nothing is recommended. */
function PlateFallback({ retry }: { readonly retry: () => void }) {
  const { t } = useI18n();
  const title = t('app.fallback.title');
  return (
    <Plate
      spoken={`${t('app.fallback.safety')}. ${title}. ${t('app.fallback.body')}`}
      safety={<SafetyLine level="unknown">{t('app.fallback.safety')}</SafetyLine>}
      action={<Button onClick={retry}>{t('ui.retry')}</Button>}
    >
      <PlateAnswer when={title} line={t('app.fallback.body')} />
    </Plate>
  );
}

function FirstNotice() {
  const { t } = useI18n();
  const accepted = useApp((s) => s.settings.noticeAccepted);
  if (accepted === NOTICE_VERSION) return null;
  return (
    <div className="app-first">
      <Notice
        title={t('app.notice.title')}
        actions={
          <Button onClick={() => useApp.getState().updateSettings({ noticeAccepted: NOTICE_VERSION })}>
            {t('app.understood')}
          </Button>
        }
      >
        {t('app.notice.body')}
      </Notice>
    </div>
  );
}
/** Raise it when the text of the notice changes, so that it is shown again. */
const NOTICE_VERSION = 1;

const panelKey = (p: Panel): string => {
  switch (p.kind) {
    case 'home':
    case 'ranking':
      return p.kind;
    case 'place':
      return `${p.point.lat},${p.point.lon}`;
    case 'compare':
      return p.points.map((x) => `${x.lat},${x.lon}`).join(' ');
  }
};
function PanelContent({ panel }: { readonly panel: Panel }) {
  switch (panel.kind) {
    case 'home':
      return <HomeSlot />;
    case 'ranking':
      return <RankingPanel period={panel.period} />;
    case 'place':
      return <PlaceSheet point={panel.point} name={panel.name} />;
    case 'compare':
      return <CompareSheet points={panel.points} />;
  }
}

function PanelSheet({ onHeight }: { readonly onHeight: (px: number) => void }) {
  const { t } = useI18n();
  const panel = useApp((s) => s.panel);
  const position = useShell((s) => s.sheet);
  const title = {
    home: () => t('app.sheet.home'),
    ranking: () => t('app.sheet.ranking'),
    place: () => (panel.kind === 'place' && panel.name) || t('app.place.unnamed'),
    compare: () => t('app.sheet.compare'),
  }[panel.kind]();
  const key = panelKey(panel);
  return (
    <Sheet
      key={key}
      title={title}
      position={position}
      onPosition={useShell.getState().setSheet}
      onHeight={onHeight}
      {...(panel.kind === 'home' ? {} : { onClose: () => useApp.getState().openPanel({ kind: 'home' }) })}
    >
      {/* Before the warnings, which come later and would push it out of sight. */}
      {panel.kind === 'home' && <FirstNotice />}
      <div className="app-connection">
        <Boundary fallback={() => null}>
          <Suspense fallback={null}>
            <ConnectionNote />
          </Suspense>
        </Boundary>
      </div>
      <Part key={key} loading={lines}>
        <PanelContent panel={panel} />
      </Part>
    </Sheet>
  );
}

function OpenDialog() {
  const { t } = useI18n();
  const dialog = useShell((s) => s.dialog);
  const close = useCallback(() => useShell.getState().openDialog(null), []);
  if (!dialog) return null;
  return (
    <Part key={dialog}>
      {dialog === 'species' && <SpeciesDialog onClose={close} />}
      {dialog === 'layers' && <LayersDialog onClose={close} />}
      {dialog === 'more' && <MoreDialog onClose={close} />}
      {dialog === 'favourites' && <FavouritesDialog onClose={close} />}
      {dialog === 'search' && (
        <Dialog title={t('app.control.search')} size="full" onClose={close}>
          <Part>
            <Search
              onChoose={(point, name) => {
                close();
                const app = useApp.getState();
                app.flyTo(point);
                app.openPanel({ kind: 'place', point, name });
              }}
            />
          </Part>
        </Dialog>
      )}
    </Part>
  );
}

/** The log brings its own header. Until it arrives, or if it fails, there is a way back. */
function LogPage() {
  return (
    <Boundary
      fallback={(retry) => (
        <View view="log">
          <ErrorNote code="internal" onRetry={retry} />
        </View>
      )}
    >
      <Suspense fallback={<View view="log">{lines}</View>}>
        <div
          className="app-view"
          onKeyDown={(e) => {
            if (e.key === 'Escape' && !e.defaultPrevented) useApp.getState().navigate('map');
          }}
        >
          <LogView />
        </div>
      </Suspense>
    </Boundary>
  );
}

/** The heavy parts wait until the answer is on screen. */
function useAfterFirstPaint(): boolean {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setTimeout(() => setReady(true), 0));
    return () => cancelAnimationFrame(id);
  }, []);
  return ready;
}

/** Longer than this without an answer, and the map goes first: it is useful by itself. */
const MAP_WAIT_MS = 4000;
/** The map waits for the answer, and then stays. */
function useMapTurn(ready: boolean): boolean {
  const answered = useShell((s) => s.answered);
  const [late, setLate] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setLate(true), MAP_WAIT_MS);
    return () => clearTimeout(timer);
  }, []);
  return ready && (answered || late);
}

/** The name of the tab, of the history and of what a screen reader says on arriving. */
function useTitle(): void {
  const { t } = useI18n();
  const view = useApp((s) => s.view);
  const panel = useApp((s) => s.panel);
  // A shared or reloaded place has no name of its own until its sheet finds it.
  const found = useOpenPlace((s) => s.title);
  const place = panel.kind === 'place' ? (panel.name ?? found) : null;
  const part =
    view === 'log'
      ? t('app.view.log')
      : view === 'settings'
        ? t('settings.title')
        : view === 'about'
          ? t('app.view.about')
          : {
              home: null,
              ranking: t('app.sheet.ranking'),
              place: place ?? t('app.place.unnamed'),
              compare: t('app.sheet.compare'),
            }[panel.kind];
  useEffect(() => {
    document.title = part === null ? t('app.title') : `${part} · ${t('app.title')}`;
  }, [part, t]);
}

/** Less map than this has room for one row of controls, not for the location button above them. */
const TIGHT_PX = 128;

/** `answer` is replaced only by the gallery, to see the layout with made-up answers. */
export function Shell({ answer = <HomePanel /> }: { readonly answer?: ReactNode }) {
  const { t } = useI18n();
  const layout = useLayout();
  const side = hasSidePanel(layout);
  const view = useApp((s) => s.view);
  const home = useApp((s) => s.panel.kind === 'home');
  const online = useApp((s) => s.online);
  const position = useShell((s) => s.sheet);
  const covered = useShell((s) => s.covered);
  const ready = useAfterFirstPaint();
  const mapTurn = useMapTurn(ready);
  useNightOffer(ready);
  useTitle();
  const root = useRef<HTMLDivElement>(null);
  const settled = useRef<ReturnType<typeof setTimeout>>(undefined);

  /** Everything that floats over the map follows the sheet through this one variable, without React. */
  const onHeight = useCallback((px: number) => {
    root.current?.style.setProperty('--covered', `${px}px`);
    clearTimeout(settled.current);
    settled.current = setTimeout(() => {
      useShell.setState({ covered: px });
      const stage = root.current?.querySelector<HTMLElement>('.app-map')?.offsetHeight ?? 0;
      root.current?.toggleAttribute('data-tight', stage > 0 && stage - px < TIGHT_PX);
    }, 120);
  }, []);

  const compact =
    layout === 'landscape' || (!side && (position === 'full' || (position === 'half' && !home)));
  // Over the whole screen on phones and tablets, the view hides the rest; on a desktop it sits beside it.
  const hidden = view !== 'map' && layout !== 'desktop';
  return (
    <div
      ref={root}
      className="app"
      data-layout={layout}
      data-sheet={side ? 'panel' : position}
      data-plate={compact ? 'compact' : 'whole'}
      data-dock={!side && position !== 'low' ? 'compact' : 'whole'}
    >
      {/* Outside the part that a full screen view switches off, so that every screen has its first heading. */}
      <header className="app-banner">
        <h1 className="ui-hidden">{t('app.title')}</h1>
        <DemoStrip />
      </header>
      <main className="app-main" inert={hidden}>
        <a
          className="app-skip"
          href="#hora"
          onClick={(e) => {
            e.preventDefault();
            const dock = document.getElementById('hora');
            (dock?.querySelector<HTMLElement>('[role="slider"]') ?? dock)?.focus();
          }}
        >
          {t('app.skip')}
        </a>
        <div className="app-top">
          <section className="app-plate" aria-label={t('app.region.answer')}>
            <Boundary fallback={(retry) => <PlateFallback retry={retry} />}>{answer}</Boundary>
          </section>
          <Boundary fallback={() => null}>
            <Suspense fallback={null}>{ready && <ConnectionBar />}</Suspense>
          </Boundary>
          <Boundary fallback={() => null}>
            <Bars />
          </Boundary>
        </div>
        <div className="app-float">
          {/* The plate shows it. Here it is only announced, at the moment the signal goes. */}
          <p className="ui-hidden" role="status">
            {!online && t('app.offline')}
          </p>
          <Part>
            <Controls />
          </Part>
          {!hidden && <ToastHost />}
        </div>
        <div className="app-sheet">
          <PanelSheet onHeight={onHeight} />
        </div>
        <section className="app-dock" id="hora" tabIndex={-1} aria-label={t('app.region.dock')} />
        {/* Hidden until its turn: the plate still grows, and an empty map moving under it is a jump. */}
        <section
          className="app-map"
          aria-label={t('app.region.map')}
          data-waiting={!mapTurn || undefined}
          // With the sheet over all of it, the focus would land where nothing is seen.
          inert={!side && position === 'full'}
        >
          {mapTurn && (
            <Part>
              <MapView bottomInset={covered} />
            </Part>
          )}
        </section>
      </main>
      {view === 'log' && <LogPage />}
      {(view === 'settings' || view === 'about') && (
        <View key={view} view={view}>
          <Part loading={lines}>
            {view === 'settings' && <SettingsView />}
            {view === 'about' && <AboutView />}
          </Part>
        </View>
      )}
      {hidden && (
        <div className="app-view-toasts">
          <ToastHost />
        </div>
      )}
      <OpenDialog />
      {ready && (
        <Boundary fallback={() => null}>
          <Suspense fallback={null}>
            <CatchFormHost />
            <AlertsHost />
          </Suspense>
        </Boundary>
      )}
      <Announcer />
    </div>
  );
}
