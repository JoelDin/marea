import {
  type Bounds,
  type ForecastTile,
  type ForecastTileId,
  type LatLon,
  type MapLayer,
  type UtcMs,
  GALICIA_BOUNDS,
  directionFrom,
  floorHour,
  forecastTilesFor,
  fromToTowards,
  inBounds,
  NODES_PER_DEGREE,
} from '@marea/shared';
import { type DataClient } from '../../contracts.ts';
import { type Format } from '../../i18n/format.ts';
import { contourLines, soften } from '../ground/contours.ts';
import { type FieldLayer, temperatureRange } from '../gl/FieldLayer.ts';
import { type FlowLayer } from '../gl/FlowLayer.ts';
import {
  type ModelCell,
  cellValue,
  isMissingGroup,
  nodeField,
  readCurrent,
  readTemperature,
  realCells,
} from '../model/cells.ts';
import { type Feature, type SetData } from '../model/features.ts';
import { RETRY_MS } from './ground.ts';
import { patchMap, useMap } from './state.ts';

export type ModelLayer = Extract<MapLayer, 'temperature' | 'currents' | 'waves' | 'wind'>;
const isModelLayer = (l: MapLayer): l is ModelLayer =>
  l === 'temperature' || l === 'currents' || l === 'waves' || l === 'wind';
/** Below this speed the direction of a current means nothing. */
const STILL_MS = 0.1;
const MAX_TILES = 20;

const point = (p: LatLon, properties: Feature['properties']): Feature => ({
  type: 'Feature',
  geometry: { type: 'Point', coordinates: [p.lon, p.lat] },
  properties,
});

/** Points tried on each side of the centre of a cell. */
const TRIES = 4;
/**
 * The nearest point of the same cell that is in the free part of the map and on water. On a phone most centres fall
 * on land, under the plate or outside, and the layer would show nothing.
 */
function nearestInCell(centre: LatLon, free: Bounds, good: (p: LatLon) => boolean): LatLon | null {
  // A little less than half a cell, so that two neighbours do not meet on their common edge.
  const step = 0.4 / NODES_PER_DEGREE / TRIES;
  const reach = step * TRIES;
  if (centre.lat - reach > free.north || centre.lat + reach < free.south) return null;
  if (centre.lon - reach > free.east || centre.lon + reach < free.west) return null;
  let best: { readonly p: LatLon; readonly d: number } | null = null;
  for (let y = -TRIES; y <= TRIES; y++)
    for (let x = -TRIES; x <= TRIES; x++) {
      const p = { lat: centre.lat + y * step, lon: centre.lon + x * step };
      const d = x * x + y * y;
      if ((!best || d < best.d) && inBounds(p, free) && good(p)) best = { p, d };
    }
  return best?.p ?? null;
}

/** Features of one hour, one per real cell. */
export function cellFeatures(
  layer: ModelLayer,
  tiles: readonly ForecastTile[],
  t: UtcMs,
  f: Format,
  sea: (p: LatLon) => boolean = () => true,
  free: Bounds | null = null,
): Feature[] {
  const group = layer === 'waves' ? 'waves' : layer === 'wind' ? 'weather' : 'ocean';
  const make = (c: ModelCell): Feature[] => {
    switch (layer) {
      case 'temperature': {
        const v = cellValue(c, 'seaTemperature', t);
        return v === null ? [] : [point(c.point, { label: f.temperature(v) })];
      }
      case 'currents': {
        const [speed, towards] = [cellValue(c, 'currentSpeed', t), cellValue(c, 'currentTowards', t)];
        if (speed === null || towards === null) return [];
        const moving = speed >= STILL_MS;
        return [
          point(c.point, { label: f.current(speed), towards, moving, strength: Math.min(1, speed / 0.8) }),
        ];
      }
      case 'waves': {
        const [height, from] = [cellValue(c, 'waveHeight', t), cellValue(c, 'waveFrom', t)];
        const period = cellValue(c, 'wavePeriod', t);
        if (height === null || from === null) return [];
        const label = period === null ? f.height(height) : `${f.height(height)} · ${f.number(period)}\u202fs`;
        return [
          point(c.point, {
            label,
            towards: fromToTowards(directionFrom(from)),
            moving: true,
            strength: Math.min(1, height / 5),
          }),
        ];
      }
      case 'wind': {
        const [speed, from] = [cellValue(c, 'windSpeed', t), cellValue(c, 'windFrom', t)];
        if (speed === null || from === null) return [];
        return [
          point(c.point, {
            label: f.speed(speed),
            towards: fromToTowards(directionFrom(from)),
            moving: true,
            strength: 1,
          }),
        ];
      }
    }
  };
  // The centre of a cell of the sea models may fall on land, where its number would say nothing.
  const good = (p: LatLon) => layer === 'wind' || sea(p);
  return realCells(tiles, group).flatMap((c) => {
    const seen =
      free && !(good(c.point) && inBounds(c.point, free)) ? nearestInCell(c.point, free, good) : null;
    if (seen) return make({ ...c, point: seen });
    return good(c.point) ? make(c) : [];
  });
}

/** Temperature, currents, waves and wind, straight from the forecast tiles the index uses. */
export class ModelController {
  private readonly data: DataClient;
  private readonly field: FieldLayer;
  private readonly flow: FlowLayer;
  private readonly setData: SetData;
  private readonly tiles = new Map<ForecastTileId, ForecastTile>();
  private readonly failed = new Set<ForecastTileId>();
  private layers: readonly ModelLayer[] = [];
  private view: { bounds: Bounds; zoom: number; free: Bounds } | null = null;
  private abort: AbortController | null = null;
  private hour: UtcMs;
  private format: Format;
  private readonly sea: (p: LatLon) => boolean;
  private animate = true;
  private drawn = '';
  /** Tiles drawn from an earlier hour's answer. A pan may cut a refresh short, so they are remembered. */
  private readonly stale = new Set<ForecastTileId>();
  private retry: ReturnType<typeof setTimeout> | undefined;

  constructor(
    data: DataClient,
    field: FieldLayer,
    flow: FlowLayer,
    setData: SetData,
    hour: UtcMs,
    format: Format,
    sea: (p: LatLon) => boolean,
  ) {
    this.sea = sea;
    this.data = data;
    this.field = field;
    this.flow = flow;
    this.setData = setData;
    this.hour = hour;
    this.format = format;
  }
  dispose(): void {
    clearTimeout(this.retry);
    this.abort?.abort();
  }
  setLayers(all: readonly MapLayer[]): void {
    this.layers = all.filter(isModelLayer);
    void this.load();
  }
  setFormat(f: Format): void {
    this.format = f;
    this.draw(true);
  }
  /** The ground arrived: now it is known which cells are on land. */
  redraw(): void {
    if (this.layers.length > 0) this.draw(true);
  }
  setAnimated(on: boolean): void {
    this.animate = on;
    this.draw(true);
  }
  /** `free` is the part that no panel covers. */
  setView(bounds: Bounds, zoom: number, free: Bounds): void {
    this.view = { bounds, zoom, free };
    this.flow.scatter();
    void this.load();
  }
  setTime(t: UtcMs): void {
    if (floorHour(t) === this.hour) return;
    this.hour = floorHour(t);
    this.draw();
  }
  /** Asks again for everything; what is drawn stays until the answer comes. */
  refresh(): void {
    this.failed.clear();
    for (const id of this.tiles.keys()) this.stale.add(id);
    void this.load();
  }

  private wanted(): ForecastTileId[] {
    if (!this.view || this.layers.length === 0) return [];
    const { bounds, zoom } = this.view;
    const centre = { lat: (bounds.north + bounds.south) / 2, lon: (bounds.east + bounds.west) / 2 };
    if (!inBounds(centre, GALICIA_BOUNDS) && zoom < 9) return [];
    const ids = forecastTilesFor(bounds);
    return ids.length > MAX_TILES ? [] : ids;
  }
  private async load(): Promise<void> {
    const ids = this.wanted();
    this.abort?.abort();
    const abort = (this.abort = new AbortController());
    clearTimeout(this.retry);
    const need = ids.filter((id) => this.stale.has(id) || (!this.tiles.has(id) && !this.failed.has(id)));
    if (this.layers.length > 0 && need.length > 0 && !ids.some((id) => this.tiles.has(id)))
      patchMap({ model: 'loading' });
    this.draw(true);
    await Promise.all(
      need.map(async (id) => {
        const r = await this.data.forecast(id, abort.signal);
        if (abort.signal.aborted) return;
        if (r.ok) {
          this.tiles.set(id, r.value.value);
          this.stale.delete(id);
        }
        // A tile with no sea does not exist. It is asked for again after a refresh.
        else if (!r.error.retryable) {
          this.failed.add(id);
          this.stale.delete(id);
          this.tiles.delete(id);
        }
        if (r.ok) this.draw(true);
      }),
    );
    if (abort.signal.aborted) return;
    this.draw(true, true);
    if (need.some((id) => this.stale.has(id) || (!this.tiles.has(id) && !this.failed.has(id))))
      this.retry = setTimeout(() => void this.load(), RETRY_MS);
  }
  private draw(force = false, settled = false): void {
    const ids = this.wanted();
    const tiles = ids.flatMap((id) => this.tiles.get(id) ?? []);
    const key = `${this.hour} ${this.layers.join()} ${ids.join()}`;
    if (!force && key === this.drawn) return;
    this.drawn = key;
    const on = (l: ModelLayer) => this.layers.includes(l) && tiles.length > 0;
    const heat = on('temperature') ? nodeField(tiles, this.hour, 1, readTemperature) : null;
    this.field.set(heat);
    const range = heat && temperatureRange(heat.values[0]!);
    if (range?.some((v, i) => v !== useMap.getState().temperature[i])) patchMap({ temperature: range });
    this.setData(
      'cells-temperature',
      on('temperature')
        ? cellFeatures('temperature', tiles, this.hour, this.format, this.sea, this.view?.free)
        : [],
    );
    const lines = heat
      ? Array.from({ length: 25 }, (_, i) => i + 5).flatMap((level) =>
          contourLines(
            {
              rows: heat.rows, cols: heat.cols, values: heat.values[0]!, step: 1 / NODES_PER_DEGREE,
              west: heat.leftCol / NODES_PER_DEGREE, north: heat.topRow / NODES_PER_DEGREE,
            }, // prettier-ignore
            level,
          ).map((line): Feature => ({
            type: 'Feature',
            geometry: { type: 'LineString', coordinates: soften(soften(line)) },
            properties: { level },
          })),
        )
      : [];
    this.setData('isotherms', lines);
    this.flow.setField(on('currents') ? nodeField(tiles, this.hour, 2, readCurrent) : null);
    // Far out, strokes; from zoom 12, or without motion, one arrow per cell.
    const strokes = on('currents') && this.animate && (this.view?.zoom ?? 0) < 12;
    this.flow.run(strokes);
    this.setData(
      'cells-currents',
      on('currents') && !strokes
        ? cellFeatures('currents', tiles, this.hour, this.format, this.sea, this.view?.free)
        : [],
    );
    this.setData(
      'cells-waves',
      on('waves') ? cellFeatures('waves', tiles, this.hour, this.format, this.sea, this.view?.free) : [],
    );
    this.setData(
      'cells-wind',
      on('wind') ? cellFeatures('wind', tiles, this.hour, this.format, this.sea, this.view?.free) : [],
    );
    if (this.layers.length === 0) patchMap({ model: 'off' });
    else {
      const groups = this.layers.map((l) => (l === 'waves' ? 'waves' : l === 'wind' ? 'weather' : 'ocean'));
      const empty = tiles.length === 0 || groups.every((g) => isMissingGroup(tiles, g));
      if (!empty) patchMap({ model: 'ready' });
      else if (settled) patchMap({ model: 'failed' });
    }
  }
}
