import './map.css';
import { type LatLon } from '@marea/shared';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useServices } from '../app/services.ts';
import { useApp } from '../app/store.ts';
import { type MapViewComponent } from '../contracts.ts';
import { useFormat, useI18n } from '../i18n/index.ts';
import { ErrorNote, hasSidePanel, useLayout } from '../ui/index.tsx';
import { Credits } from './controls/Credits.tsx';
import { Legend, ScaleBar } from './controls/Legend.tsx';
import { LocateNote, MapControls } from './controls/MapControls.tsx';
import { Markers } from './controls/Markers.tsx';
import { Notes } from './controls/Notes.tsx';
import { Staff } from './controls/Staff.tsx';
import { Dock } from './dock/Dock.tsx';
import { useFollowNow, useHandData } from './dock/hand.ts';
import { MapEngine, hasWebGl2 } from './engine/engine.ts';
import { patchMap, useMap } from './engine/state.ts';
import { useReducedMotion, useTheme } from './look.ts';

/** Buttons of the shell in more than one row, as with very large text, take the lower part of the map for themselves. */
const rowsOfControls = (): number => {
  const h = document.querySelector<HTMLElement>('.app-controls')?.offsetHeight ?? 0;
  return h > 64 ? h : 0;
};
/** Space the plate and the staff take from the map, so that places are centred in what is left. */
const EDGE = 24;

export const MapView: MapViewComponent = ({ bottomInset }) => {
  const services = useServices();
  const i18n = useI18n();
  const f = useFormat();
  const layout = useLayout();
  const theme = useTheme();
  const reduced = useReducedMotion();
  const canvas = useRef<HTMLDivElement>(null);
  const [engine, setEngine] = useState<MapEngine | null>(null);
  const status = useMap((s) => s.status);
  // The shell draws the section before this part loads; what goes in it is the clock of the map.
  const [dock] = useState(() => document.getElementById('hora'));
  const panel = useApp((s) => s.panel);
  useHandData();
  useFollowNow();

  // Texts and format of the first render are enough to start; later ones arrive through `setLanguage`.
  const first = useRef({ i18n, f });
  useEffect(() => {
    if (!canvas.current) return;
    if (!hasWebGl2()) {
      patchMap({ status: 'unavailable' });
      return;
    }
    let made: MapEngine;
    try {
      made = new MapEngine(canvas.current, services, first.current.i18n, first.current.f, (p) =>
        useApp.getState().openPanel({ kind: 'place', point: p, name: null }),
      );
    } catch (e) {
      console.warn('Map', e);
      patchMap({ status: 'unavailable' });
      return;
    }
    setEngine(made);
    return () => {
      setEngine(null);
      made.dispose();
      patchMap({ status: 'starting' });
    };
  }, [services]);
  useEffect(() => engine?.setLanguage(i18n, f), [engine, i18n, f]);
  useEffect(() => engine?.setTheme(), [engine, theme]);
  useEffect(() => engine?.setMotion(reduced), [engine, reduced]);
  const insets = useMemo(
    () => ({
      top: EDGE,
      right: EDGE,
      left: layout === 'phone' ? 22 + EDGE : 60,
      bottom: bottomInset + EDGE + rowsOfControls(),
    }),
    [bottomInset, layout],
  );
  useEffect(() => {
    engine?.setInsets(insets);
    if (engine && panel.kind === 'place') engine.reveal(panel.point);
  }, [engine, insets, panel]);

  const goTo = (p: LatLon) => engine?.goTo(p);
  // A phone on its side leaves the map little more than a strip.
  const low = layout === 'landscape';
  return (
    <div className="map" data-side={hasSidePanel(layout) || undefined}>
      <div className="map-canvas" ref={canvas} />
      <Staff />
      {status === 'unavailable' ? (
        <div className="map-none">
          <ErrorNote code="mapUnavailable" />
        </div>
      ) : (
        <>
          <Notes />
          <div className="map-foot">
            <div className="map-foot-start">
              {!low && <Legend />}
              {!low && layout !== 'phone' && <ScaleBar />}
            </div>
            <div className="map-foot-end">
              <Credits />
              <MapControls onZoom={(by) => engine?.zoomBy(by)} onLocate={goTo} />
            </div>
          </div>
          {/* After the buttons in the order of the keyboard, under them on the screen. */}
          {engine && status === 'ready' && <Markers engine={engine} bottomInset={bottomInset} />}
          <LocateNote onLocate={goTo} />
        </>
      )}
      {dock && <Dock host={dock} />}
    </div>
  );
};
