import {
  type ErrorEvent,
  type GeoJSONSource,
  type MapMouseEvent,
  Map as MapLibreMap,
  setWorkerUrl,
} from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { scoringConfig, zones } from '@marea/config';
import {
  type Bounds,
  type Gazetteer,
  type LatLon,
  type MapLayer,
  EUROPE_BOUNDS,
  clamp,
  floorHour,
} from '@marea/shared';
import { sitePath } from '../../app/site.ts';
import { useApp } from '../../app/store.ts';
import { type I18n, type Services } from '../../contracts.ts';
import { type Format } from '../../i18n/format.ts';
import { FieldLayer } from '../gl/FieldLayer.ts';
import { FlowLayer } from '../gl/FlowLayer.ts';
import { GroundStore } from '../gl/GroundLayer.ts';
import { ScoreGlLayer } from '../gl/ScoreLayer.ts';
import { type Line } from '../ground/contours.ts';
import { ENCLOSED } from '../ground/tiles.ts';
import { addImages } from '../style/images.ts';
import { paletteBytes } from '../style/palette.ts';
import { BASE_SOURCE, SLOT, buildStyle } from '../style/style.ts';
import { syncStyle } from '../style/sync.ts';
import { type MapTokens, readTokens } from '../style/tokens.ts';
import { FrameController } from './frames.ts';
import { GroundController } from './ground.ts';
import { ModelController } from './model.ts';
import { type SetData } from '../model/features.ts';
import { SpotIndex } from './spotIndex.ts';
import { patchMap, useMap } from './state.ts';

setWorkerUrl(workerUrl);

/** OpenFreeMap, when the server has not said which one to use. */
const DEFAULT_BASE = 'https://tiles.openfreemap.org/planet';
const PHOTO =
  'https://www.ign.es/wmts/pnoa-ma?layer=OI.OrthoimageCoverage&style=default&tilematrixset=GoogleMapsCompatible' +
  '&Service=WMTS&Request=GetTile&Version=1.0.0&Format=image/jpeg&TileMatrix={z}&TileCol={x}&TileRow={y}';
const MAX_RATIO = 2;
/** Without a base map tile this long after a move, our own chart is drawn meanwhile. */
const BASE_PATIENCE_MS = 2500;

export const hasWebGl2 = (): boolean => {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    gl?.getExtension('WEBGL_lose_context')?.loseContext();
    return gl !== null;
  } catch {
    return false;
  }
};
export interface Insets {
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
  readonly left: number;
}
const ORDER: Record<string, number> = { port: 0, cape: 1, island: 2, beach: 3, inlet: 4 };

/** The map without its panels: owns MapLibre, the layers drawn by code and what feeds them. */
export class MapEngine {
  readonly map: MapLibreMap;
  readonly spots = new SpotIndex();
  readonly ground: GroundController;
  private readonly services: Services;
  private readonly score = new ScoreGlLayer();
  private readonly store = new GroundStore();
  private readonly field = new FieldLayer();
  private readonly flow: FlowLayer;
  private readonly model: ModelController;
  private readonly frames: FrameController;
  private readonly off: (() => void)[] = [];
  private tokens: MapTokens = readTokens();
  private i18n: I18n;
  private places: Gazetteer | null = null;
  /** Places of the gazetteer whose name is beside a mark. */
  private named: readonly string[] = [];
  private insets: Insets = { top: 0, right: 0, bottom: 0, left: 0 };
  /** Somebody, and not the app, chose what is on screen. */
  private moved = false;
  private baseTimer: ReturnType<typeof setTimeout> | undefined;
  private saveTimer: ReturnType<typeof setTimeout> | undefined;
  private baseUrl: string | null = null;
  private ready = false;
  /** Between a lost WebGL context and the style loaded again. */
  private lost = false;
  private gone = false;

  constructor(
    container: HTMLElement,
    services: Services,
    i18n: I18n,
    format: Format,
    onTap: (p: LatLon) => void,
  ) {
    this.services = services;
    this.i18n = i18n;
    const app = useApp.getState();
    this.baseUrl = app.meta?.basemapTiles ?? null;
    const at = app.settings.lastPoint;
    this.map = new MapLibreMap({
      container,
      style: this.style(),
      center: [at.lon, at.lat],
      zoom: clamp(app.settings.lastZoom, 5, 17),
      minZoom: 4.5,
      maxZoom: 17,
      maxBounds: [
        EUROPE_BOUNDS.west - 6,
        EUROPE_BOUNDS.south - 6,
        EUROPE_BOUNDS.east + 6,
        EUROPE_BOUNDS.north + 4,
      ],
      pixelRatio: Math.min(MAX_RATIO, devicePixelRatio),
      attributionControl: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      boxZoom: false,
      renderWorldCopies: false,
      fadeDuration: 120,
      maxTileCacheSize: 60,
    });
    this.map.touchZoomRotate.disableRotation();
    this.map.keyboard.disableRotation();
    // The wrapper names the map. The canvas is one more stop for the keyboard: arrows pan, + and - zoom.
    this.map.getCanvas().setAttribute('aria-label', i18n.t('map.canvas'));
    this.ground = new GroundController(services.data, this.store, this.onContours, () => {
      this.look();
      this.model.redraw();
    });
    this.flow = new FlowLayer((p) => (this.ground.exposureAt(p) ?? 1) >= ENCLOSED);
    this.model = new ModelController(
      services.data,
      this.field,
      this.flow,
      this.setData,
      app.time,
      format,
      (p) => this.ground.exposureAt(p) !== 0,
    );
    this.frames = new FrameController(
      services.score,
      this.score,
      this.spots,
      scoringConfig().confidence.bands.medium,
    );
    addImages(this.map, this.tokens);
    this.map.on('load', this.onLoad);
    this.map.on('click', (e: MapMouseEvent) => onTap({ lat: e.lngLat.lat, lon: e.lngLat.lng }));
    this.map.on('error', this.onError);
    this.map.on('moveend', this.onMoved);
    this.map.on('movestart', (e: { readonly originalEvent?: unknown }) => {
      clearTimeout(this.baseTimer);
      if (!e.originalEvent) return;
      this.moved = true;
      this.byHand = true;
    });
    this.map.on('idle', () => this.checkBase(true));
    this.map.on('webglcontextlost', this.onLost);
    this.map.on('webglcontextrestored', this.onRestored);
  }
  dispose(): void {
    this.gone = true;
    clearTimeout(this.baseTimer);
    clearTimeout(this.saveTimer);
    for (const f of this.off) f();
    this.frames.dispose();
    this.model.dispose();
    this.ground.dispose();
    this.map.remove();
  }

  private style() {
    return buildStyle(this.tokens, {
      tiles: this.baseUrl && this.absolute(this.baseUrl),
      origin: location.origin + sitePath('/').slice(0, -1),
    });
  }
  /** MapLibre loads from a worker, which has no page to complete a short address. */
  private absolute(url: string): string {
    return new URL(url, location.href).href;
  }
  private readonly setData: SetData = (source, features) => {
    if (this.gone || this.lost) return;
    void this.map
      .getSource<GeoJSONSource>(source)
      ?.setData({ type: 'FeatureCollection', features: [...features] });
  };

  private readonly onLoad = (): void => {
    if (this.gone) return;
    this.addCodeLayers();
    this.applyTheme();
    this.ready = true;
    patchMap({ status: 'ready' });
    const watch = <T>(select: (s: ReturnType<typeof useApp.getState>) => T, run: (v: T) => void) =>
      this.off.push(useApp.subscribe(select, run));
    watch(
      (s) => s.settings.layers,
      () => this.applyLayers(),
    );
    watch(
      (s) => floorHour(s.now),
      () => this.model.refresh(),
    );
    watch(
      (s) => s.settings.mode,
      () => this.applyLayers(),
    );
    watch(
      (s) => s.time,
      (t) => this.model.setTime(t),
    );
    watch(
      (s) => s.meta?.basemapTiles,
      (url) => this.useBase(url ?? null),
    );
    watch(
      (s) => s.cameraTarget,
      () => this.follow(),
    );
    watch((s) => s.online, (online) => {
      if (!online) return;
      this.model.refresh();
      this.onMoved();
    }); // prettier-ignore
    if (!this.baseUrl) this.baseTimer = setTimeout(() => this.useBase(DEFAULT_BASE), BASE_PATIENCE_MS);
    void this.loadPlaces();
    this.zoneData();
    this.applyLayers();
    this.onMoved();
    this.follow();
  };
  private addCodeLayers(): void {
    const { map } = this;
    map.addLayer(this.store.base, SLOT.ground);
    map.addLayer(this.field, SLOT.colour);
    map.addLayer(this.store.tint, SLOT.colour);
    map.addLayer(this.store.gaps, SLOT.colour);
    map.addLayer(this.score, SLOT.colour);
    map.addLayer(this.flow, SLOT.movement);
  }

  setTheme(): void {
    this.tokens = readTokens();
    if (!this.ready) return;
    syncStyle(this.map, this.style());
    addImages(this.map, this.tokens);
    this.applyTheme();
    this.applyLayers();
  }
  setLanguage(i18n: I18n, format: Format): void {
    this.i18n = i18n;
    this.map.getCanvas().setAttribute('aria-label', i18n.t('map.canvas'));
    this.model.setFormat(format);
    if (this.ready) this.zoneData();
  }
  private applyTheme(): void {
    this.score.setTheme(this.tokens, paletteBytes(this.tokens.score));
    this.field.setPalette(paletteBytes(this.tokens.temperature));
    this.flow.setColour(this.tokens.flow);
    this.store.setTheme(this.tokens);
  }
  setMotion(reduced: boolean): void {
    this.model.setAnimated(!reduced);
  }

  private applyLayers(): void {
    if (!this.ready) return;
    const { layers, mode } = useApp.getState().settings;
    const on = (l: MapLayer) => layers.includes(l);
    const photo = on('photo') && !this.tokens.night;
    this.score.configure({
      boat: mode === 'boat',
      tint: on('score'),
    });
    const show = (id: string, visible: boolean) => {
      if (this.map.getLayer(id)) this.map.setLayoutProperty(id, 'visibility', visible ? 'visible' : 'none');
    };
    for (const { id } of this.map.getStyle().layers) {
      if (id.startsWith('contour')) show(id, on('depth'));
      if (id.startsWith('zone')) show(id, on('zones'));
    }
    this.filterPlaces();
    this.photo(photo);
    this.model.setLayers(layers);
    // Both stand on the same points: side by side, with one label under the other.
    const apart = on('waves') && on('wind') ? 26 : 0;
    this.map.setPaintProperty('arrow-wave', 'icon-translate', [-apart, 0]);
    this.map.setPaintProperty('arrow-wind', 'icon-translate', [apart, 0]);
    this.map.setLayoutProperty('arrow-wave', 'text-offset', [0, apart ? 3.7 : 1.7]);
    this.look();
    this.needs();
  }
  /** Spanish aerial photo. Hidden, not recoloured, on the red night screen. */
  private photo(on: boolean): void {
    if (on && !this.map.getSource('photo')) {
      this.map.addSource('photo', {
        type: 'raster',
        tiles: [PHOTO],
        tileSize: 256,
        maxzoom: 19,
        bounds: [-9.6, 35.9, 4.6, 44],
      });
      this.map.addLayer({ id: 'photo', type: 'raster', source: 'photo' }, SLOT.colour);
    }
    if (this.map.getLayer('photo'))
      this.map.setLayoutProperty('photo', 'visibility', on ? 'visible' : 'none');
  }
  private needs(): void {
    const { layers } = useApp.getState().settings;
    const on = (l: MapLayer) => layers.includes(l);
    this.ground.require({
      depth: on('depth') || on('seabed'),
      coast: useMap.getState().ownBase || on('currents') || on('temperature') || on('waves'),
    });
  }
  /** What the ground tiles draw, from the layers chosen and the state of the base map. */
  private look(): void {
    const { layers } = useApp.getState().settings;
    const on = (l: MapLayer) => layers.includes(l);
    const colour = on('seabed')
      ? 'seabed'
      : on('depth') && !on('score') && !on('temperature') && !on('photo')
        ? 'depth'
        : null;
    const model = on('temperature') || on('currents');
    this.store.show({ ownBase: useMap.getState().ownBase, colour, enclosed: on('temperature') });
    patchMap({ enclosed: model && this.ground.hasEnclosed() });
  }
  private readonly onContours = (lines: readonly { readonly level: number; readonly line: Line }[]): void =>
    this.setData(
      'contours',
      lines.map(({ level, line }) => ({
        type: 'Feature',
        geometry: { type: 'LineString', coordinates: line },
        properties: { level },
      })),
    );

  private async loadPlaces(): Promise<void> {
    const r = await this.services.data.gazetteer();
    if (!r.ok || this.gone) return;
    this.places = r.value;
    this.placeData();
  }
  /** Places with a mark of the page are not named twice. From a boat, harbours have a drawing of their own. */
  private filterPlaces(): void {
    if (!this.map.getLayer('place')) return;
    const boat = useApp.getState().settings.mode === 'boat';
    this.map.setFilter('place', [
      'all',
      ['!', ['in', ['get', 'id'], ['literal', [...this.named]]]],
      ['any', ['!=', ['get', 'kind'], 'port'], !boat],
    ]);
    this.map.setLayoutProperty('harbour', 'visibility', boat ? 'visible' : 'none');
  }
  /** The base map names towns; the gazetteer names the coast, and towns too when it is alone. */
  private placeData(): void {
    const alone = useMap.getState().ownBase;
    this.setData(
      'places',
      (this.places?.places ?? [])
        .filter((p) => p.kind in ORDER || (alone && p.kind === 'town'))
        .map((p) => ({
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
          properties: { id: p.id, kind: p.kind, name: p.name, order: ORDER[p.kind] ?? -1 },
        })),
    );
  }
  private zoneData(): void {
    const { t } = this.i18n;
    this.setData(
      'zones',
      // Those of one species cover whole rías; the score and the sheet tell them, not the chart.
      zones()
        .features.filter((f) => !f.properties.onlySpecies)
        .map((f) => ({
          type: 'Feature',
          geometry: f.geometry,
          properties: {
            effect: f.properties.effect,
            marginM: f.properties.marginM,
            label: t(f.properties.effect === 'closed' ? 'map.zone.closed' : 'map.zone.restricted'),
          },
        })),
    );
  }

  /** The address of the base map came late, or a default is used because it never did. */
  private useBase(url: string | null): void {
    if (!url || this.baseUrl || this.gone) return;
    clearTimeout(this.baseTimer);
    this.baseUrl = url;
    if (this.lost) return;
    syncStyle(this.map, this.style());
    this.watchBase();
  }
  private readonly onError = (e: ErrorEvent & { readonly sourceId?: string }): void => {
    // Failed tiles are a state of the screen, not a fault of the app.
    if (e.sourceId === BASE_SOURCE || !this.ready) this.watchBase(400);
    else if (e.sourceId !== 'photo') console.warn('Map', e.error);
  };
  private watchBase(after = BASE_PATIENCE_MS): void {
    clearTimeout(this.baseTimer);
    this.baseTimer = setTimeout(() => this.checkBase(false), after);
  }
  private checkBase(settled: boolean): void {
    if (!this.ready || this.gone) return;
    const has =
      this.map.getLayer('water') !== undefined &&
      this.map.queryRenderedFeatures({ layers: ['water'] }).length > 0;
    // While tiles are on their way, the last state stays, except that a chart is better than a blank.
    if (!has && !settled && !this.baseUrl) return;
    const own = !has;
    if (own === useMap.getState().ownBase) return;
    patchMap({ ownBase: own });
    this.placeData();
    this.needs();
    this.look();
  }

  private bounds(): Bounds {
    const b = this.map.getBounds();
    return { west: b.getWest(), east: b.getEast(), south: b.getSouth(), north: b.getNorth() };
  }
  /** The part no panel covers, less the room of half a symbol. */
  private freeBounds(): Bounds {
    const { clientWidth: w, clientHeight: h } = this.map.getContainer();
    const { top, right, bottom, left } = this.padding();
    const half = 22;
    const a = this.map.unproject([left + half, top + half]);
    const b = this.map.unproject([w - right - half, h - bottom - 2 * half]);
    return { west: a.lng, north: a.lat, east: b.lng, south: b.lat };
  }
  /** The user dragged or pinched the map since the app last took it somewhere. */
  private byHand = false;
  private readonly onMoved = (): void => {
    if (!this.ready || this.gone) return;
    const zoom = this.map.getZoom();
    const c = this.map.getCenter();
    const bounds = this.bounds();
    const centre = { lat: c.lat, lon: c.lng };
    patchMap({ zoom, centre, metresPerPixel: (78271.517 * Math.cos((c.lat * Math.PI) / 180)) / 2 ** zoom });
    this.frames.setView({ bounds, zoom });
    this.ground.setView(bounds, zoom);
    this.model.setView(bounds, zoom, this.freeBounds());
    this.look();
    this.watchBase();
    clearTimeout(this.saveTimer);
    // Looking at the place of a link or of a search does not move one's own coast: only going there by hand does.
    if (!this.byHand || useApp.getState().panel.kind === 'place') return;
    this.saveTimer = setTimeout(() => {
      const lastPoint = { lat: Number(centre.lat.toFixed(4)), lon: Number(centre.lon.toFixed(4)) };
      useApp.getState().updateSettings({ lastPoint, lastZoom: clamp(Number(zoom.toFixed(2)), 5, 17) });
    }, 800);
  };
  /** Phones take the context away from pages in the background. MapLibre drops its style with it. */
  private readonly onLost = (): void => {
    this.ready = false;
    this.lost = true;
    clearTimeout(this.baseTimer);
    for (const layer of [this.score, this.field, this.flow, this.store]) layer.lose();
  };
  /** MapLibre brings back its own style, but only when that has loaded can the rest be added. */
  private readonly onRestored = (): void => {
    if (this.gone) return;
    void this.map.once('style.load', () => {
      if (this.gone) return;
      this.lost = false;
      addImages(this.map, this.tokens);
      syncStyle(this.map, this.style());
      this.addCodeLayers();
      this.applyTheme();
      this.ready = true;
      this.placeData();
      this.zoneData();
      this.ground.restart();
      this.applyLayers();
      this.onMoved();
    });
  };

  /** Space covered by the plate, the sheet and the staff: places are centred in what is left. */
  setInsets(insets: Insets): void {
    this.insets = insets;
    // A flight that has begun already takes the new space into account where it matters: `goTo`.
    if (this.map.isMoving()) void this.map.once('moveend', () => this.fit());
    else this.fit();
  }
  /** What the map leaves free. At least a strip, also with the sheet on top of everything. */
  private padding(): Insets {
    const { clientHeight: h } = this.map.getContainer();
    const { top, bottom } = this.insets;
    return { ...this.insets, bottom: clamp(bottom, 0, Math.max(0, h - top - 80)) };
  }
  /**
   * The centre of the map is that of the free part. Until somebody moves it, the coast chosen when opening stays
   * there; afterwards a panel that opens or closes does not move what is on screen.
   */
  private fit(): void {
    if (this.gone) return;
    const padding = this.padding();
    const old = this.map.getPadding();
    if ((['top', 'right', 'bottom', 'left'] as const).every((k) => old[k] === padding[k])) return;
    if (!this.moved) return void this.map.jumpTo({ padding });
    const { clientWidth: w, clientHeight: h } = this.map.getContainer();
    const middle = this.map.unproject([
      (padding.left + w - padding.right) / 2,
      (padding.top + h - padding.bottom) / 2,
    ]);
    this.map.jumpTo({ padding, center: middle });
  }
  private follow(): void {
    const target = useApp.getState().cameraTarget;
    if (!target) return;
    this.goTo(target.point, target.zoom);
    useApp.getState().cameraDone();
  }
  goTo(p: LatLon, zoom?: number): void {
    this.moved = true;
    this.byHand = false;
    this.map.easeTo({
      center: [p.lon, p.lat],
      zoom: zoom ?? Math.max(this.map.getZoom(), 12),
      padding: this.padding(),
      ...this.camera(),
    });
  }
  /** Moves only when the point is hidden or close to an edge: a tap must not make the map jump. */
  reveal(p: LatLon): void {
    const at = this.map.project([p.lon, p.lat]);
    const { clientWidth: w, clientHeight: h } = this.map.getContainer();
    const { top, right, bottom, left } = this.insets;
    const edge = 40;
    if (at.x > left + edge && at.x < w - right - edge && at.y > top + edge && at.y < h - bottom - edge)
      return;
    this.goTo(p, this.map.getZoom());
  }
  zoomBy(step: number): void {
    this.moved = true;
    this.map.easeTo({ zoom: this.map.getZoom() + step, ...this.camera() });
  }
  /** Room taken by the marks and the panels of the page: names of the map keep out of the square at each point. */
  keepClear(
    points: readonly { readonly lng: number; readonly lat: number }[],
    named: readonly string[],
  ): void {
    if (named.join() !== this.named.join()) {
      this.named = named;
      this.filterPlaces();
    }
    this.setData(
      'marks',
      points.map((p) => ({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
        properties: {},
      })),
    );
  }
  /** The list of spots changed: frames already used must be read again. */
  reread(): void {
    if (this.ready) this.frames.restart();
  }
  private camera(): { duration: number } {
    const ms = Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--d-camera'));
    return { duration: Number.isFinite(ms) ? ms : 280 };
  }
}
