/**
 * Frozen contracts between the parts of the web app. Types only. Every part exports the names given here from
 * its own index file, so any part can be built and tested with a fake of the others.
 */
import {
  type AppError,
  type Bounds,
  type CatchEntry,
  type DistanceOrigin,
  type Gazetteer,
  type PointAnswer,
  type SharedView,
  type SpeciesRecords,
  type SpotWithGround,
  type CatchExport,
  type ConditionsSnapshot,
  type ErrorCode,
  type Favourite,
  type ForecastTile,
  type ForecastTileId,
  type Freshness,
  type GeocodeAnswer,
  type GridQuality,
  type GroundTileId,
  type LatLon,
  type Loadable,
  type Locale,
  type MapLayer,
  type MessageKey,
  type MessageParam,
  type MessageRef,
  type Meta,
  type PointHour,
  type Ranking,
  type Result,
  type SatelliteTile,
  type ScoreFrame,
  type ScoreQuery,
  type Settings,
  type TideSeries,
  type UtcMs,
  type WarningsReport,
} from '@marea/shared';
import { type ReactNode } from 'react';

// ---- app/: router and state store (shell builder) --------------------------------------------------------

export type View = 'map' | 'log' | 'settings' | 'about';
/** What fills the panel over the map. */
export type Panel =
  | { readonly kind: 'home' }
  | { readonly kind: 'ranking'; readonly period: 'now' | 'week' }
  | { readonly kind: 'place'; readonly point: LatLon; readonly name: string | null }
  | { readonly kind: 'compare'; readonly points: readonly [LatLon, LatLon] };

export interface AppState {
  readonly meta: Meta | null;
  readonly online: boolean;
  /** App clock, refreshed each minute; `meta.fixedNow` in demo and mock modes. Never call Date.now() elsewhere. */
  readonly now: UtcMs;
  /** Hour shown on the map. May be fractional while dragging: the map blends two frames. */
  readonly time: UtcMs;
  /** True while the scrubber moves: draft grids, no point requests. */
  readonly scrubbing: boolean;
  readonly view: View;
  readonly panel: Panel;
  readonly settings: Settings;
  readonly userLocation: LatLon | null;
  /**
   * Map centre when the app opened. Without a user location, distances and the first answer refer to it, and
   * the screen names it. It does not follow the map: the list would reorder while panning.
   */
  readonly openingPoint: LatLon;
  /**
   * Hour asked for by a shared link, until the user chooses any time. If it is over or not forecast yet, the map
   * shows the nearest hour offered and `linkNotice` (app/selectors.ts) says so on screen.
   */
  readonly linkTime: UtcMs | null;
  /** Where the map should go; the map clears it by calling `cameraDone`. */
  readonly cameraTarget: { readonly point: LatLon; readonly zoom?: number } | null;
}
export interface AppActions {
  /** Once, before the first render: saved settings and the address opened. The link wins over the settings. */
  restore: (settings: Settings, link: SharedView) => void;
  setMeta: (meta: Meta) => void;
  setOnline: (online: boolean) => void;
  /** Every minute, and at once when the page becomes visible again, before anything is shown as allowed. */
  tick: (now: UtcMs) => void;
  setTime: (time: UtcMs, scrubbing: boolean) => void;
  navigate: (view: View) => void;
  openPanel: (panel: Panel) => void;
  updateSettings: (patch: Partial<Settings>) => void;
  setUserLocation: (point: LatLon | null) => void;
  flyTo: (point: LatLon, zoom?: number) => void;
  cameraDone: () => void;
}
export type AppStore = AppState & AppActions;

// ---- data/: server client (data builder) ------------------------------------------------------------------

export interface Loaded<T> {
  readonly value: T;
  readonly freshness: Freshness;
  /** Part of what it needed failed and may come later: worth asking again. */
  readonly incomplete?: boolean;
  /** Some of it was still on its way when this was answered. Resolves when asking again would tell more. */
  readonly later?: Promise<unknown>;
}
/** One request at a time per key; retries with backoff; never throws. Falls back to the saved copy offline. */
export interface DataClient {
  meta: () => Promise<Result<Meta>>;
  forecast: (id: ForecastTileId, signal?: AbortSignal) => Promise<Result<Loaded<ForecastTile>>>;
  /** Raw bytes for the workers. */
  forecastBytes: (id: ForecastTileId, signal?: AbortSignal) => Promise<Result<Loaded<ArrayBuffer>>>;
  groundBytes: (
    kind: 'seafloor' | 'coast',
    id: GroundTileId,
    signal?: AbortSignal,
  ) => Promise<Result<ArrayBuffer>>;
  /** Port table in Galicia, model series elsewhere. */
  tides: (point: LatLon, signal?: AbortSignal) => Promise<Result<Loaded<TideSeries>>>;
  /** When the service cannot be read, `unavailable` with the last good list in `lastKnown`. */
  warnings: (signal?: AbortSignal) => Promise<Result<Loaded<WarningsReport>>>;
  satellite: (id: ForecastTileId, signal?: AbortSignal) => Promise<Result<Loaded<SatelliteTile>>>;
  /** Joined from its three files. Empty groups never happen: a missing file is an error. */
  spots: () => Promise<Result<readonly SpotWithGround[]>>;
  gazetteer: () => Promise<Result<Gazetteer>>;
  speciesRecords: () => Promise<Result<SpeciesRecords>>;
  geocode: (q: string, near: LatLon, signal: AbortSignal) => Promise<Result<GeocodeAnswer>>;
}

// ---- worker/: scoring client (scoring builder) ------------------------------------------------------------

export interface PointForecast extends PointAnswer {
  readonly tides: TideSeries | null;
  /** There are tides for this place, but they could not be read now. */
  readonly tidesFailed: boolean;
}
/** Built from an hour already loaded: the sheet and "guardar captura" use the same values the user saw. */
export type SnapshotOf = (hour: PointHour, forecast: PointForecast) => ConditionsSnapshot;
export interface ScoreClient {
  /**
   * Loads what the view needs, then calls back with frames, nearest hour first. Sends new frames by itself when
   * data arrives or `validUntil` passes. Returns the stop function.
   */
  watchGrid: (
    request: {
      readonly view: Bounds;
      readonly zoom: number;
      readonly quality: GridQuality;
      readonly query: ScoreQuery;
      readonly around: UtcMs;
    },
    onFrame: (frame: ScoreFrame) => void,
    onError: (error: AppError) => void,
  ) => () => void;
  recycle: (frame: ScoreFrame) => void;
  /** The 168 hours offered. */
  point: (point: LatLon, query: ScoreQuery, signal?: AbortSignal) => Promise<Result<Loaded<PointForecast>>>;
  /** For a catch written later: any hour still in the saved forecast (72 h back). null when it is not there. */
  snapshotAt: (point: LatLon, query: ScoreQuery, t: UtcMs) => Promise<Result<ConditionsSnapshot | null>>;
  rank: (
    request: {
      readonly query: ScoreQuery;
      readonly outlookAt: LatLon;
      readonly from: DistanceOrigin;
      readonly maxDistanceKm: number | null;
      readonly period: 'now' | 'week';
    },
    signal?: AbortSignal,
  ) => Promise<Result<Loaded<Ranking>>>;
}

// ---- home/: first answer and ranking ------------------------------------------------------------------------

/** Every kind of HomeAnswer, the question for a species on first use, and the no-safe-window screen. */
export type HomePanelComponent = () => ReactNode;
export type RankingPanelComponent = (props: { readonly period: 'now' | 'week' }) => ReactNode;

// ---- map/, sheet/, log/: feature components ---------------------------------------------------------------

export interface MapViewProps {
  /** Height covered by the panel, so the map centres what is visible. */
  readonly bottomInset: number;
}
/**
 * Score layer on the graphics card. Uploads happen only when an hour arrives or the view changes; while the
 * scrubber moves inside an hour only the blend factor changes. See docs/ARCHITECTURE.md, section 2.5.
 */
export interface ScoreLayer {
  /** Uploads a frame as two textures with that frame's own bounds. Never called per animation frame. */
  upload: (frame: ScoreFrame) => void;
  /**
   * Chooses the two uploaded hours to blend and how far between them, 0 to 1. Uniforms only. One may be a draft
   * and the other a full frame, so each is placed by its own bounds. Scores blend; flags never do: the shader
   * reads both hours and shows the worse one.
   */
  show: (from: UtcMs, to: UtcMs, mix: number) => void;
  /** Replaces the 256-colour table: theme or red-night mode. */
  setPalette: (rgba: Uint8Array) => void;
  has: (t: UtcMs) => boolean;
}
export type MapViewComponent = (props: MapViewProps) => ReactNode;
export interface SearchProps {
  readonly onChoose: (point: LatLon, name: string) => void;
}
export type SearchComponent = (props: SearchProps) => ReactNode;
export interface PlaceSheetProps {
  readonly point: LatLon;
  readonly name: string | null;
}
export type PlaceSheetComponent = (props: PlaceSheetProps) => ReactNode;
export type CompareSheetComponent = (props: { readonly points: readonly [LatLon, LatLon] }) => ReactNode;
export type TideCurveComponent = (props: {
  readonly series: TideSeries;
  readonly from: UtcMs;
  readonly to: UtcMs;
  readonly now: UtcMs;
  readonly time: UtcMs;
  readonly onPick?: (t: UtcMs) => void;
}) => ReactNode;
export type LogViewComponent = () => ReactNode;

// ---- offline/: device storage and saved areas (log and offline builder) -----------------------------------

export interface DeviceStore {
  readSettings: () => Settings;
  writeSettings: (settings: Settings) => Result<void>;
  favourites: () => Promise<Result<readonly Favourite[]>>;
  saveFavourite: (f: Favourite) => Promise<Result<void>>;
  removeFavourite: (id: string) => Promise<Result<void>>;
  catches: () => Promise<Result<readonly CatchEntry[]>>;
  saveCatch: (entry: CatchEntry, newPhotos: ReadonlyMap<string, Blob>) => Promise<Result<void>>;
  removeCatch: (id: string) => Promise<Result<void>>;
  photo: (id: string) => Promise<Result<Blob>>;
  exportCatches: () => Promise<Result<CatchExport>>;
  /** Merges by id, newer `updatedAt` wins; all or nothing. */
  importCatches: (file: CatchExport) => Promise<Result<{ readonly added: number; readonly updated: number }>>;
  subscribe: (listener: () => void) => () => void;
}
export interface SavedArea {
  readonly id: string;
  readonly name: string;
  readonly bounds: Bounds;
  readonly savedAt: UtcMs;
  readonly bytes: number;
  readonly basemapTiles: number;
}
/**
 * Saving an area stores its basemap, its ground tiles, the forecast tiles of that moment and 60 days of tides.
 * Basemap and ground stay until removed. The forecast ages as any other and is refreshed only by using the app
 * online: the list says "previsión de hace 2 días".
 */
export interface OfflineAreas {
  /** Counts basemap tiles first; refuses more than 3000 tiles or 50 MB. `bytes` includes everything. */
  estimate: (bounds: Bounds) => Promise<Result<{ readonly tiles: number; readonly bytes: number }>>;
  save: (
    name: string,
    bounds: Bounds,
    onProgress: (done: number, total: number) => void,
    signal: AbortSignal,
  ) => Promise<Result<SavedArea>>;
  list: () => Promise<readonly SavedArea[]>;
  remove: (id: string) => Promise<void>;
}
/** Mounted once by the shell. Checks favourites when the app opens or comes back, and shows what it finds. */
export type AlertsHostComponent = () => ReactNode;
/** Opens the entry form with the conditions of that place and hour already attached. */
export type OpenCatchForm = (draft: {
  readonly point: LatLon | null;
  readonly placeName: string | null;
  readonly conditions: ConditionsSnapshot | null;
}) => void;

// ---- i18n/ (shell and translations builder) ---------------------------------------------------------------

export interface I18n {
  readonly locale: Locale;
  t: (key: MessageKey, params?: Readonly<Record<string, MessageParam>>) => string;
  ref: (message: MessageRef) => string;
  /** `.one` or `.other` is added to the key by Intl.PluralRules. */
  plural: (key: MessageKey, count: number, params?: Readonly<Record<string, MessageParam>>) => string;
  list: (items: readonly string[]) => string;
}

// ---- ui/: shared controls (shell and translations builder) ------------------------------------------------

export type IconName =
  | 'cloud'
  | 'arrow' | 'back' | 'bell' | 'boat' | 'calendar' | 'camera' | 'check' | 'chevronDown'
  | 'chevronLeft' | 'chevronRight' | 'chevronUp' | 'clock' | 'close' | 'compare'
  | 'current' | 'danger' | 'depth' | 'download' | 'edit' | 'export' | 'external' | 'favourite' | 'favouriteOn' | 'fish' | 'import'
  | 'info' | 'layers' | 'light' | 'list' | 'locate' | 'log' | 'map' | 'minus' | 'moon' | 'more'
  | 'offline' | 'pause' | 'play'
  | 'plus' | 'pressure' | 'search' | 'seabed' | 'settings' | 'share' | 'shelter' | 'shore' | 'sun' | 'temperature'
  | 'themeNight' | 'tide' | 'tideFalling' | 'tideRising' | 'trash' | 'unknown'
  | 'warning' | 'wave' | 'wind' | 'zone'; // prettier-ignore
export interface ButtonProps {
  readonly children: ReactNode;
  readonly onClick: () => void;
  readonly tone?: 'primary' | 'plain' | 'danger';
  readonly icon?: IconName;
  readonly disabled?: boolean;
  readonly busy?: boolean;
}
export interface IconButtonProps {
  readonly icon: IconName;
  /** Accessible name, already translated. */
  readonly label: string;
  readonly onClick: () => void;
  readonly pressed?: boolean;
}
export interface SegmentedProps<T extends string> {
  readonly label: string;
  readonly value: T;
  readonly options: readonly {
    readonly value: T;
    readonly label: string;
    readonly icon?: IconName;
    /** When the label is in another language than the page. */
    readonly lang?: string;
  }[];
  readonly onChange: (value: T) => void;
}
/** Resting heights on a phone. On wide screens the sheet is a side panel and ignores them. */
export type SheetPosition = 'low' | 'half' | 'full';
export interface SheetProps {
  readonly title: string;
  readonly children: ReactNode;
  readonly onClose?: () => void;
  readonly position: SheetPosition;
  /** After a drag, a key or a tap on the handle. The caller keeps the value. */
  readonly onPosition: (position: SheetPosition) => void;
  /** Reports the covered height in pixels while dragged and when it settles. */
  readonly onHeight?: (px: number) => void;
}
export interface ScoreBadgeProps {
  readonly score: number | null;
  readonly band: 'high' | 'medium' | 'low' | null;
  readonly blocked: boolean;
  readonly size?: 'small' | 'large';
}
/** Draws loading, empty, error and stale states the same way everywhere; children only see good data. */
export interface LoadableViewProps<T> {
  readonly state: Loadable<T>;
  readonly skeleton: ReactNode;
  readonly onRetry?: () => void;
  readonly children: (value: T, freshness: Freshness) => ReactNode;
}
export interface ErrorNoteProps {
  readonly code: ErrorCode;
  readonly onRetry?: () => void;
}

/** What the root builds once and passes through React context (`useServices`). Tests pass fakes. */
export interface Services {
  readonly data: DataClient;
  readonly score: ScoreClient;
  readonly device: DeviceStore;
  readonly areas: OfflineAreas;
}
export type LayerToggle = { readonly layer: MapLayer; readonly on: boolean };
