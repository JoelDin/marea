import {
  type ForecastTileId,
  type LatLon,
  type ModelNode,
  FORECAST_TILE_NODES,
  isForecastTileId,
} from './geo.ts';
import { HOUR } from './time.ts';
import { type UtcMs, utcMs } from './units.ts';
import { type Container, ContainerError, decodeContainer, encodeContainer } from './container.ts';
import { parseOrThrow, z, zLat, zLon, zUtcMs } from './zod.ts';

/**
 * Variables come from three separate upstream requests, each with its own cells, age and cache time.
 * Sea level is not among them on purpose: water level always arrives as a TideSeries, already corrected.
 */
export const FORECAST_GROUPS = ['ocean', 'waves', 'weather'] as const;
export type ForecastGroup = (typeof FORECAST_GROUPS)[number];

interface VariableSpec {
  readonly group: ForecastGroup;
  /** Name in the Open-Meteo request. */
  readonly upstream: string;
  /** Unit that `hourly_units` must report, or the answer is rejected. */
  readonly unit: string;
  /** Stored integer = round(value * scale). */
  readonly scale: number;
}
const spec = (group: ForecastGroup, upstream: string, unit: string, scale: number): VariableSpec => ({
  group,
  upstream,
  unit,
  scale,
});

export const FORECAST_VARIABLES = {
  seaTemperature: spec('ocean', 'sea_surface_temperature', '°C', 100),
  currentSpeed: spec('ocean', 'ocean_current_velocity', 'm/s', 100),
  /** Direction TOWARDS. */
  currentTowards: spec('ocean', 'ocean_current_direction', '°', 1),
  inverseBarometer: spec('ocean', 'invert_barometer_height', 'm', 1000),
  /** Significant height of the whole sea (swell plus wind waves). */
  waveHeight: spec('waves', 'wave_height', 'm', 100),
  /** Direction FROM. */
  waveFrom: spec('waves', 'wave_direction', '°', 1),
  /** MEAN period, never to be labelled peak. */
  wavePeriod: spec('waves', 'wave_period', 's', 100),
  swellHeight: spec('waves', 'swell_wave_height', 'm', 100),
  swellFrom: spec('waves', 'swell_wave_direction', '°', 1),
  swellPeriod: spec('waves', 'swell_wave_period', 's', 100),
  windSpeed: spec('weather', 'wind_speed_10m', 'm/s', 100),
  /** Direction FROM. */
  windFrom: spec('weather', 'wind_direction_10m', '°', 1),
  /** Highest gust of the PRECEDING hour. */
  windGust: spec('weather', 'wind_gusts_10m', 'm/s', 100),
  pressure: spec('weather', 'pressure_msl', 'hPa', 10),
  cloudCover: spec('weather', 'cloud_cover', '%', 1),
  /** Sum of the PRECEDING hour. */
  precipitation: spec('weather', 'precipitation', 'mm', 10),
  airTemperature: spec('weather', 'temperature_2m', '°C', 10),
  weatherCode: spec('weather', 'weather_code', 'wmo code', 1),
  /** Tens of metres; capped at 320 km by the integer range. */
  visibility: spec('weather', 'visibility', 'm', 0.1),
  cape: spec('weather', 'cape', 'J/kg', 1),
} as const satisfies Record<string, VariableSpec>;

export type ForecastVariable = keyof typeof FORECAST_VARIABLES;
export const FORECAST_VARIABLE_NAMES = Object.keys(FORECAST_VARIABLES) as ForecastVariable[];
export const variablesOf = (group: ForecastGroup): ForecastVariable[] =>
  FORECAST_VARIABLE_NAMES.filter((v) => FORECAST_VARIABLES[v].group === group);

/**
 * Three days back (temperature trend, swell after a storm) and nine ahead, today included: a copy fetched late
 * in the day and served until its hard limit still covers the 168 hours offered.
 */
export const FORECAST_PAST_HOURS = 72;
export const FORECAST_AHEAD_HOURS = 216;
export const FORECAST_HOURS = FORECAST_PAST_HOURS + FORECAST_AHEAD_HOURS;
/** What the interface offers: now plus 167 hours. */
export const HORIZON_HOURS = 168;

/** Farthest real cell whose value may stand in for a node, always with its distance recorded. */
export const MAX_BORROW_KM = 20;
export const MISSING = -32768;

const zSource = z.object({
  /** Centre of the real upstream cell. */
  lat: zLat,
  lon: zLon,
  /** Distance from the node centre to that cell; above about 5 km the value is borrowed. */
  km: z.number().check(z.minimum(0), z.maximum(MAX_BORROW_KM)),
  /** The straight line from the cell to the node crosses more than 1 km of land in one stretch. */
  acrossLand: z.boolean(),
});
export type NodeSource = z.infer<typeof zSource>;

const zGroupMeta = z.object({
  /** null = this group failed and every value of it is missing. */
  fetchedAt: z.nullable(zUtcMs),
  /** One entry per node; null when no real cell is within MAX_BORROW_KM. */
  sources: z.array(z.nullable(zSource)),
});

export const zForecastHeader = z.object({
  kind: z.literal('forecast'),
  id: z.custom<ForecastTileId>((v) => typeof v === 'string' && isForecastTileId(v), 'bad tile id'),
  /**
   * First hour, the same for the three groups: 00:00 UTC three days before the newest group was fetched. The
   * server moves older groups onto it and leaves their last hours missing. Later hours follow every 3600 s in
   * UTC, so daylight saving never matters here.
   */
  start: zUtcMs,
  hours: z.int().check(z.minimum(1), z.maximum(400)),
  /**
   * In Galicia, the nodes of `data/nodes.json` that fall in this tile: sea within 12 nautical miles, plus the
   * neighbours needed to interpolate there. Elsewhere, every node with sea.
   */
  nodes: z.array(z.object({ row: z.int(), col: z.int() })).check(z.maxLength(FORECAST_TILE_NODES ** 2)),
  groups: z.object({ ocean: zGroupMeta, waves: zGroupMeta, weather: zGroupMeta }),
  /** 'live', or a sample used by demo and mock modes. The interface must label anything but live. */
  origin: z.enum(['live', 'sample']),
});
export type ForecastHeader = z.infer<typeof zForecastHeader>;

export interface ForecastTile {
  readonly header: ForecastHeader;
  /** node index * hours + hour index, scaled integers, MISSING where absent. */
  readonly data: Readonly<Record<ForecastVariable, Int16Array>>;
}

/** Physical value, or null when missing. Never invents a number. */
export function readForecast(
  tile: ForecastTile,
  variable: ForecastVariable,
  nodeIndex: number,
  hourIndex: number,
): number | null {
  const { hours, nodes } = tile.header;
  if (nodeIndex < 0 || nodeIndex >= nodes.length || hourIndex < 0 || hourIndex >= hours) return null;
  const raw = tile.data[variable][nodeIndex * hours + hourIndex];
  return raw === undefined || raw === MISSING ? null : raw / FORECAST_VARIABLES[variable].scale;
}
export const nodeIndexIn = (tile: ForecastTile, node: ModelNode): number =>
  tile.header.nodes.findIndex((n) => n.row === node.row && n.col === node.col);
/** Index of the hour that contains t; may fall outside the tile. */
export const hourIndexIn = (header: ForecastHeader, t: UtcMs): number =>
  Math.floor((t - header.start) / HOUR);
export const hourAt = (header: ForecastHeader, index: number): UtcMs => utcMs(header.start + index * HOUR);

export function quantise(variable: ForecastVariable, value: number | null | undefined): number {
  if (value === null || value === undefined || !Number.isFinite(value)) return MISSING;
  return Math.min(32767, Math.max(-32767, Math.round(value * FORECAST_VARIABLES[variable].scale)));
}

export function encodeForecastTile(tile: ForecastTile): Uint8Array<ArrayBuffer> {
  return encodeContainer(
    tile.header,
    FORECAST_VARIABLE_NAMES.map((name) => ({ name, data: tile.data[name], stride: tile.header.hours })),
  );
}
export function decodeForecastTile(bytes: Uint8Array): ForecastTile {
  const c: Container<unknown> = decodeContainer(bytes);
  const header = parseOrThrow(zForecastHeader, c.header, 'forecast header');
  const cells = header.nodes.length * header.hours;
  const perNode = FORECAST_GROUPS.map((g) => header.groups[g].sources);
  if (perNode.some((a) => a.length !== header.nodes.length)) throw new ContainerError('node lists disagree');
  const data = {} as Record<ForecastVariable, Int16Array>;
  for (const name of FORECAST_VARIABLE_NAMES) {
    const layer = c.layers.get(name);
    if (!(layer instanceof Int16Array) || layer.length !== cells) {
      throw new ContainerError(`forecast layer ${name} is missing or has the wrong size`);
    }
    data[name] = layer;
  }
  return { header, data };
}

/** What the sheet shows next to a value taken from the model. */
export interface ModelProvenance {
  readonly group: ForecastGroup;
  readonly cell: LatLon;
  /** From the scored point to the cell. */
  readonly distanceKm: number;
  /** "Celda de otra ría". */
  readonly acrossLand: boolean;
  readonly fetchedAt: UtcMs;
}

/** `data/nodes.json`, made once by tools/ground. */
export const zNodeList = z.object({
  version: z.int(),
  attribution: z.array(z.string()),
  /** [row, col] from north to south, then west to east. */
  nodes: z.array(z.tuple([z.int(), z.int()])),
});
export type NodeList = z.infer<typeof zNodeList>;
