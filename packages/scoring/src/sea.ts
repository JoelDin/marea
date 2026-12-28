/**
 * What the worker holds, and how it becomes the inputs of the index. No network and no clock: data comes in with
 * `put`, the time comes with each question.
 */
import { moonPhaseAt, sunAt } from '@marea/astro';
import { safetyConfig } from '@marea/config';
import { assessSafety } from '@marea/safety';
import {
  type CoastTile,
  type ForecastGroup,
  type ForecastTile,
  type ForecastTileId,
  type GroundInput,
  type GroundLevel,
  type HourInput,
  type LatLon,
  type NodeSource,
  type SafetyInput,
  type SafetyResult,
  type SatelliteTile,
  type SeafloorTile,
  type ShownValues,
  type TideSeries,
  type UtcMs,
  type WarningsReport,
  AGE_LIMITS,
  COAST_LAYERS,
  FORECAST_GROUPS,
  FORECAST_TILE_NODES,
  GROUND_CELLS_PER_DEGREE,
  GROUND_STATE,
  GROUND_TILE_SIZE,
  HOUR,
  NODES_PER_DEGREE,
  NO_BEARING,
  SEABED_CLASSES,
  SEAFLOOR_LAYERS,
  ZONE_STATE,
  addHours,
  decodeDepth,
  directionFrom,
  directionTowards,
  distanceKm,
  groundState,
  hourIndexIn,
  nodeAt,
  nodeCentre,
  readForecast,
  type ForecastVariable,
  zoneState,
} from '@marea/shared';
import { nearestTidePort, tideAt, tideCoefficient } from '@marea/tides';

/** `absent` = asked for, and there is no such tile: nothing to wait for. */
type Kept<T> = T | 'absent';
/** Farthest model tide series that may stand in for a place without its own. */
const MAX_TIDE_KM = 60;

export class ScoreData {
  readonly forecast = new Map<string, Kept<ForecastTile>>();
  readonly seafloor = new Map<string, Kept<SeafloorTile>>();
  readonly coast = new Map<string, Kept<CoastTile>>();
  readonly satellite = new Map<string, SatelliteTile>();
  readonly tides = new Map<string, TideSeries>();
  warnings: WarningsReport | null = null;
  /** Grows with each change, so that prepared cells know when they are old. */
  revision = 0;

  touch(): void {
    this.revision++;
  }
  static tideKey(s: TideSeries): string {
    return s.source.kind === 'port' ? `port ${s.source.portId}` : `model ${s.source.lat} ${s.source.lon}`;
  }
  /** The table of the nearest port; elsewhere the series of the sea nearest the centre of the forecast tile. */
  tideFor(node: { readonly row: number; readonly col: number }, centre: LatLon): TideSeries | null {
    const port = nearestTidePort(centre);
    const table = port && this.tides.get(`port ${port.id}`);
    if (table) return table;
    // Halfway between the first and the last node of the tile.
    const half = (v: number) =>
      (Math.floor(v / FORECAST_TILE_NODES) * FORECAST_TILE_NODES + (FORECAST_TILE_NODES - 1) / 2) /
      NODES_PER_DEGREE;
    const middle = { lat: half(node.row), lon: half(node.col) };
    let best: { readonly s: TideSeries; readonly km: number } | null = null;
    for (const s of this.tides.values()) {
      if (s.source.kind !== 'model') continue;
      const km = distanceKm(middle, s.source);
      if (km <= MAX_TIDE_KM && (!best || km < best.km)) best = { s, km };
    }
    return best?.s ?? null;
  }
}

/** Which limits apply; the exposure itself only chooses between the two shore columns. */
/** Under it the horizon and the water can no longer be told apart. */
const CIVIL_TWILIGHT_DEG = -6;
/** Each stands for a range of exposure with the same limits. */
export type SafetyClass = keyof typeof EXPOSURE_OF;
/** An exposure inside the range of each class. */
const EXPOSURE_OF = {
  shoreSheltered: 0,
  shore: safetyConfig().exposedAbove,
  shoreExposed: 1,
  boat: 1,
} as const;

/** One model node at one moment of the app clock, with what it has computed so far. */
export class SeaNode {
  readonly centre: LatLon;
  /** null = its tile has not arrived. */
  readonly tile: ForecastTile | null;
  readonly index: number;
  readonly sources: Readonly<Record<ForecastGroup, NodeSource | null>>;
  readonly tide: TideSeries | null;
  /** Worst of the groups in use: 0 fresh, 1 at the hard limit. */
  readonly ageFraction: number;
  readonly expired: boolean;
  readonly #satellite: SatelliteTile['nodes'][number] | undefined;
  readonly #now: UtcMs;
  readonly #hours = new Map<UtcMs, HourInput>();
  readonly #safety = new Map<string, SafetyResult>();
  readonly #sunUp = new Map<UtcMs, boolean>();

  constructor(
    data: ScoreData,
    row: number,
    col: number,
    tile: ForecastTile | null,
    index: number,
    now: UtcMs,
  ) {
    this.centre = nodeCentre({ row, col });
    this.tile = tile;
    this.index = index;
    this.#now = now;
    const source = (g: ForecastGroup) =>
      tile && tile.header.groups[g].fetchedAt !== null
        ? (tile.header.groups[g].sources[index] ?? null)
        : null;
    this.sources = { ocean: source('ocean'), waves: source('waves'), weather: source('weather') };
    this.tide = data.tideFor({ row, col }, this.centre);
    const id = `f_${Math.floor(row / FORECAST_TILE_NODES)}_${Math.floor(col / FORECAST_TILE_NODES)}`;
    this.#satellite = data.satellite.get(id)?.nodes.find((n) => n.row === row && n.col === col);
    let fraction = 0;
    let expired = false;
    for (const g of FORECAST_GROUPS) {
      const at = tile?.header.groups[g].fetchedAt ?? null;
      if (at === null) continue;
      const { soft, hard } = AGE_LIMITS[g];
      fraction = Math.max(fraction, Math.min(1, (now - at - soft) / (hard - soft)));
      expired ||= now - at > hard;
    }
    this.ageFraction = Math.max(0, fraction);
    this.expired = expired;
  }

  read(v: ForecastVariable, t: UtcMs): number | null {
    return this.tile ? readForecast(this.tile, v, this.index, hourIndexIn(this.tile.header, t)) : null;
  }

  hour(t: UtcMs): HourInput {
    const known = this.#hours.get(t);
    if (known) return known;
    const change = (v: ForecastVariable, hours: number) => {
      const [now, before] = [this.read(v, t), this.read(v, addHours(t, -hours))];
      return now === null || before === null ? null : now - before;
    };
    const direction = (v: ForecastVariable) => {
      const d = this.read(v, t);
      return d === null ? null : directionFrom(d);
    };
    const s = this.#satellite;
    /** Satellite values have their own date; one that is too old is no value. */
    const recent = (value: number | null | undefined, date: UtcMs | null | undefined) =>
      value === undefined || value === null || !date || this.#now - date > AGE_LIMITS.satellite.hard
        ? null
        : value;
    const sun = sunAt(this.centre, t);
    const hour: HourInput = {
      t,
      seaTemperatureC: this.read('seaTemperature', t),
      seaTemperatureTrendC: change('seaTemperature', 72),
      currentMs: this.read('currentSpeed', t),
      waveHeightM: this.read('waveHeight', t),
      wavePeriodS: this.read('wavePeriod', t),
      waveFrom: direction('waveFrom'),
      windMs: this.read('windSpeed', t),
      windFrom: direction('windFrom'),
      cloudCover: this.read('cloudCover', t),
      pressureTrendHpa: change('pressure', 24),
      tide: this.tide && tideAt(this.tide, t),
      coefficient: this.tide && tideCoefficient(this.tide, t),
      sunAltitudeDeg: sun.altitudeDeg,
      sunRising: sun.rising,
      moonPhase: moonPhaseAt(t),
      chlorophyll: recent(s?.chlorophyll, s?.chlorophyllDate),
      temperatureFront: recent(s?.front, s?.frontDate),
    };
    this.#hours.set(t, hour);
    return hour;
  }

  /** Dates of the satellite values that `hour` uses. */
  get satelliteDates(): { readonly chlorophyll: UtcMs | null; readonly front: UtcMs | null } {
    const s = this.#satellite;
    const used = (value: number | null | undefined, date: UtcMs | null | undefined) =>
      value === undefined || value === null || !date || this.#now - date > AGE_LIMITS.satellite.hard
        ? null
        : date;
    return { chlorophyll: used(s?.chlorophyll, s?.chlorophyllDate), front: used(s?.front, s?.frontDate) };
  }

  /** Without official warnings, which depend on the place and not on the node. */
  safety(t: UtcMs, kind: SafetyClass): SafetyResult {
    const key = `${t} ${kind}`;
    const known = this.#safety.get(key);
    if (known) return known;
    const result = assessSafety(this.safetyInput(t, kind === 'boat' ? 'boat' : 'shore', EXPOSURE_OF[kind]));
    this.#safety.set(key, result);
    return result;
  }
  safetyInput(t: UtcMs, mode: SafetyInput['mode'], exposure: number | null): SafetyInput {
    const header = this.tile?.header;
    const hours = [-1, 0, 1].flatMap((d) => {
      const at = addHours(t, d);
      const i = header ? hourIndexIn(header, at) : -1;
      if (!header || i < 0 || i >= header.hours) return [];
      return [
        {
          t: at,
          waveHeightM: this.read('waveHeight', at),
          wavePeriodS: this.read('wavePeriod', at),
          windMs: this.read('windSpeed', at),
          gustMs: this.read('windGust', at),
          visibilityM: this.read('visibility', at),
          weatherCode: this.read('weatherCode', at),
          capeJkg: this.read('cape', at),
          precipitationMm: this.read('precipitation', at),
        },
      ];
    });
    const cell = this.sources.waves;
    return {
      t,
      mode,
      exposure,
      cell: cell && { lat: cell.lat, lon: cell.lon },
      hours,
      warnings: [],
      warningsChecked: true,
      forecastExpired: this.expired,
      leadHours: (t - this.#now) / HOUR,
      dark: [t, addHours(t, 1)].some((x) => sunAt(this.centre, x).altitudeDeg < CIVIL_TWILIGHT_DEG),
    };
  }

  /** The whole hour has the sun above the horizon: boats may only fish between sunrise and sunset. */
  sunUp(t: UtcMs): boolean {
    let up = this.#sunUp.get(t);
    if (up === undefined) {
      up = [t, addHours(t, 1)].every((x) => sunAt(this.centre, x).altitudeDeg > 0);
      this.#sunUp.set(t, up);
    }
    return up;
  }
}

export interface NodeUse {
  readonly node: SeaNode;
  /** Of those in use at the place; they add up to 1. */
  readonly weight: number;
}

/** The data as seen at one moment of the app clock. Make a new one when the data or the clock change. */
export class Sea {
  readonly data: ScoreData;
  readonly now: UtcMs;
  readonly revision: number;
  readonly #nodes = new Map<number, SeaNode | null>();
  readonly #corners = new Map<number, readonly (SeaNode | null)[]>();
  /** Some tile that a question needed has not arrived. */
  missingTiles = false;

  constructor(data: ScoreData, now: UtcMs) {
    this.data = data;
    this.now = now;
    this.revision = data.revision;
  }

  /** null = no real cell there, so the node is left out. With nulls inside = its tile has not arrived. */
  node(row: number, col: number): SeaNode | null {
    const key = row * 100_000 + col;
    const known = this.#nodes.get(key);
    if (known !== undefined) return known;
    const id: ForecastTileId = `f_${Math.floor(row / FORECAST_TILE_NODES)}_${Math.floor(col / FORECAST_TILE_NODES)}`;
    const tile = this.data.forecast.get(id);
    let node: SeaNode | null = null;
    if (tile === undefined) node = new SeaNode(this.data, row, col, null, -1, this.now);
    else if (tile !== 'absent') {
      const index = tile.header.nodes.findIndex((n) => n.row === row && n.col === col);
      const { ocean, waves } = tile.header.groups;
      // A group that failed has no list to trust: only a group that answered can say "there is no cell".
      const none = (g: typeof ocean) => g.fetchedAt !== null && !g.sources[index];
      if (index >= 0 && !(none(ocean) && none(waves))) {
        node = new SeaNode(this.data, row, col, tile, index, this.now);
      }
    }
    this.#nodes.set(key, node);
    return node;
  }

  /** The four nodes around: south-west, south-east, north-west, north-east. Same rule as `surroundingNodes`. */
  corners(row: number, col: number): readonly (SeaNode | null)[] {
    const key = row * 100_000 + col;
    let c = this.#corners.get(key);
    if (!c) {
      c = [
        this.node(row, col),
        this.node(row, col + 1),
        this.node(row + 1, col),
        this.node(row + 1, col + 1),
      ];
      this.#corners.set(key, c);
    }
    return c;
  }
  /** The node of a place without a model: it knows only the clock and the tide table. */
  bareNode(p: LatLon): SeaNode {
    const { row, col } = nodeAt(p);
    return new SeaNode(this.data, row, col, null, -1, this.now);
  }
  nodesAt(p: LatLon): readonly NodeUse[] {
    const y = p.lat * NODES_PER_DEGREE;
    const x = p.lon * NODES_PER_DEGREE;
    const [row, col] = [Math.floor(y), Math.floor(x)];
    const [fy, fx] = [y - row, x - col];
    const weights = [(1 - fy) * (1 - fx), (1 - fy) * fx, fy * (1 - fx), fy * fx];
    const uses = this.corners(row, col).flatMap((node, i) =>
      node && weights[i]! > 0 ? [{ node, weight: weights[i]! }] : [],
    );
    const total = uses.reduce((sum, u) => sum + u.weight, 0);
    if (uses.some((u) => u.node.tile === null)) this.missingTiles = true;
    return uses.map((u) => ({ node: u.node, weight: u.weight / total }));
  }
}

/** Distance good to 0.1 % over the 30 km that matter here, and several times faster than the exact one. */
export const nearKm = (lat: number, lon: number, cosLat: number, cell: LatLon): number =>
  111.195 * Math.hypot(cell.lat - lat, (cell.lon - lon) * cosLat);
/** The worse of the wave and the ocean cell. null when neither is known. */
export function cellKm(node: SeaNode, lat: number, lon: number, cosLat: number): number | null {
  const { waves, ocean } = node.sources;
  if (!waves && !ocean) return null;
  return Math.max(waves ? nearKm(lat, lon, cosLat, waves) : 0, ocean ? nearKm(lat, lon, cosLat, ocean) : 0);
}

/** Values of the nearest node that has each group, exactly as received. */
export function shownAt(nodes: readonly NodeUse[], point: LatLon, t: UtcMs): ShownValues {
  const near = nearestPerGroup(nodes, point);
  const get = (g: ForecastGroup, v: ForecastVariable) => near[g]?.read(v, t) ?? null;
  const from = (g: ForecastGroup, v: ForecastVariable) => {
    const d = get(g, v);
    return d === null ? null : directionFrom(d);
  };
  const towards = get('ocean', 'currentTowards');
  return {
    seaTemperatureC: get('ocean', 'seaTemperature'),
    currentMs: get('ocean', 'currentSpeed'),
    currentTowards: towards === null ? null : directionTowards(towards),
    waveHeightM: get('waves', 'waveHeight'),
    wavePeriodS: get('waves', 'wavePeriod'),
    waveFrom: from('waves', 'waveFrom'),
    swellHeightM: get('waves', 'swellHeight'),
    swellPeriodS: get('waves', 'swellPeriod'),
    swellFrom: from('waves', 'swellFrom'),
    windMs: get('weather', 'windSpeed'),
    windFrom: from('weather', 'windFrom'),
    gustMs: get('weather', 'windGust'),
    pressureHpa: get('weather', 'pressure'),
    airTemperatureC: get('weather', 'airTemperature'),
    cloudCover: get('weather', 'cloudCover'),
    precipitationMm: get('weather', 'precipitation'),
    visibilityM: get('weather', 'visibility'),
    weatherCode: get('weather', 'weatherCode'),
  };
}
/**
 * The node whose real cell is nearest to the point, by group; one across land only when there is no other. Not
 * the nearest node: near the coast a node may take its values from a cell in another ría.
 */
export function nearestPerGroup(
  nodes: readonly NodeUse[],
  point: LatLon,
): Readonly<Record<ForecastGroup, SeaNode | null>> {
  const first = (g: ForecastGroup) => {
    let best: { readonly node: SeaNode; readonly cost: number } | null = null;
    for (const { node } of nodes) {
      const cell = node.sources[g];
      if (!cell) continue;
      const cost = distanceKm(point, cell) + (cell.acrossLand ? 1000 : 0);
      if (!best || cost < best.cost) best = { node, cost };
    }
    return best?.node ?? null;
  };
  return { ocean: first('ocean'), waves: first('waves'), weather: first('weather') };
}

// ---- Ground ---------------------------------------------------------------------------------------------

/** Reads ground cells one after another; neighbours are nearly always in the same tile. */
export class GroundReader {
  readonly #data: ScoreData;
  readonly level: GroundLevel;
  #ty = NaN;
  #tx = NaN;
  #seafloor: SeafloorTile | null = null;
  #coast: CoastTile | null = null;
  /** Some tile had not arrived. */
  missingTiles = false;

  constructor(data: ScoreData, level: GroundLevel) {
    this.#data = data;
    this.level = level;
  }
  /** Points at the cell and says where in the tile it is, or -1 when either tile is not there. */
  seek(lat: number, lon: number): number {
    const n = GROUND_CELLS_PER_DEGREE[this.level];
    const row = Math.floor((90 - lat) * n);
    const col = Math.floor((lon + 180) * n);
    const ty = Math.floor(row / GROUND_TILE_SIZE);
    const tx = Math.floor(col / GROUND_TILE_SIZE);
    if (ty !== this.#ty || tx !== this.#tx) {
      this.#ty = ty;
      this.#tx = tx;
      const id = `${this.level}_${ty}_${tx}`;
      const [s, c] = [this.#data.seafloor.get(id), this.#data.coast.get(id)];
      if (s === undefined || c === undefined) this.missingTiles = true;
      this.#seafloor = s === undefined || s === 'absent' ? null : s;
      this.#coast = c === undefined || c === 'absent' ? null : c;
    }
    if (!this.#seafloor || !this.#coast) return -1;
    return (row - ty * GROUND_TILE_SIZE) * GROUND_TILE_SIZE + (col - tx * GROUND_TILE_SIZE);
  }
  /** The three below need a `seek` that did not give -1. */
  isLand(i: number): boolean {
    return groundState(this.#coast!.state[i]!) === GROUND_STATE.land;
  }
  zone(i: number): GroundInput['zone'] {
    const z = zoneState(this.#coast!.state[i]!);
    return z === ZONE_STATE.closed ? 'closed' : z === ZONE_STATE.margin ? 'margin' : 'none';
  }
  read(i: number): GroundInput {
    const s = this.#seafloor!;
    const c = this.#coast!;
    const state = groundState(c.state[i]!);
    const depth = decodeDepth(s.depth[i]!);
    const bearing = c.shoreBearing[i]!;
    return {
      state: state === GROUND_STATE.land ? 'land' : state === GROUND_STATE.drying ? 'drying' : 'sea',
      zone: this.zone(i),
      depth,
      slopeDeg: depth === null ? null : s.slope[i]! * SEAFLOOR_LAYERS.slope.step,
      reliefNearM: depth === null ? null : s.reliefNear[i]! * SEAFLOOR_LAYERS.reliefNear.step,
      reliefWideM: depth === null ? null : s.reliefWide[i]! * SEAFLOOR_LAYERS.reliefWide.step,
      headland: c.headland[i]! * COAST_LAYERS.headland.step,
      seabed: SEABED_CLASSES[s.seabed[i]!] ?? 'unknown',
      shoreDistanceM: c.shoreDistance[i]! * COAST_LAYERS.shoreDistance.step,
      toShore: bearing === NO_BEARING ? null : directionTowards(bearing * COAST_LAYERS.shoreBearing.step),
      exposure: c.exposure[i]! * COAST_LAYERS.exposure.step,
      smoothedSeafloor: s.header.smoothedSource,
      depthSource: s.header.depthSource,
      maskFromDepth: c.header.maskSource === 'depthSign',
    };
  }
}
/** Nothing is known of the ground: no index, but the sea and the weather can still be shown. */
export const UNKNOWN_GROUND: GroundInput = {
  state: 'sea',
  zone: 'none',
  depth: null,
  slopeDeg: null,
  reliefNearM: null,
  reliefWideM: null,
  headland: null,
  seabed: 'unknown',
  shoreDistanceM: 0,
  toShore: null,
  exposure: 1,
  smoothedSeafloor: false,
  depthSource: 'emodnet',
  maskFromDepth: false,
};
export const hoursFrom = (t: UtcMs, now: UtcMs): number => (t - Math.floor(now / HOUR) * HOUR) / HOUR;
