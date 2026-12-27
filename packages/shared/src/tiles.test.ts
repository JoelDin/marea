import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ContainerError, decodeContainer, encodeContainer, gunzipBytes, gzipBytes } from './container.ts';
import {
  FORECAST_HOURS,
  FORECAST_VARIABLES,
  FORECAST_VARIABLE_NAMES,
  type ForecastTile,
  type ForecastVariable,
  MISSING,
  decodeForecastTile,
  encodeForecastTile,
  hourAt,
  hourIndexIn,
  nodeIndexIn,
  quantise,
  readForecast,
  variablesOf,
} from './forecast.ts';
import { DEFAULT_POINT, forecastTileAt, groundCellAt, nodeAt } from './geo.ts';
import {
  GROUND_CELLS,
  type SeafloorTile,
  decodeCoastTile,
  decodeDepth,
  decodeSeafloorTile,
  encodeDepth,
  encodeSeafloorTile,
  groundState,
  packState,
  zoneState,
} from './ground.ts';
import { parseOpenMeteoGmt } from './time.ts';
import { utcMs } from './units.ts';

const fixture = (name: string) =>
  JSON.parse(readFileSync(new URL(`../../../fixtures/open-meteo/${name}.json`, import.meta.url), 'utf8')) as {
    hourly: Record<string, (number | null)[]> & { time: string[] };
    hourly_units: Record<string, string>;
  };

describe('container', () => {
  it('keeps every integer type at its limits', () => {
    const layers = [
      { name: 'a', data: Uint8Array.of(0, 255, 0, 128), stride: 2 },
      { name: 'b', data: Int8Array.of(-128, 127, 0, -1), stride: 4 },
      { name: 'c', data: Uint16Array.of(0, 65535, 1, 32768), stride: 3 },
      { name: 'd', data: Int16Array.of(-32768, 32767, 0, -1), stride: 1 },
    ];
    const back = decodeContainer(encodeContainer({ x: 'ñ' }, layers));
    expect(back.header).toEqual({ x: 'ñ' });
    for (const l of layers) expect(back.layers.get(l.name)).toEqual(l.data);
  });
  it('rejects pages, cut files and trailing bytes', () => {
    const good = encodeContainer({}, [{ name: 'a', data: Uint8Array.of(1, 2, 3), stride: 3 }]);
    expect(() => decodeContainer(new TextEncoder().encode('<html>Request Rejected</html>'))).toThrow(
      ContainerError,
    );
    expect(() => decodeContainer(new Uint8Array(0))).toThrow(ContainerError);
    expect(() => decodeContainer(good.slice(0, -1))).toThrow(/cut short/);
    expect(() => decodeContainer(Uint8Array.of(...good, 0))).toThrow(/extra bytes/);
  });
  it('packs, unpacks, accepts unpacked bytes and stops at the size limit', async () => {
    const raw = new Uint8Array(100_000).fill(7);
    const packed = await gzipBytes(raw);
    expect(packed.length).toBeLessThan(1000);
    expect(await gunzipBytes(packed)).toEqual(raw);
    expect(await gunzipBytes(raw)).toBe(raw);
    await expect(gunzipBytes(packed, 50_000)).rejects.toThrow(/larger than allowed/);
    await expect(gunzipBytes(packed.slice(0, 40))).rejects.toThrow();
  });
});

describe('forecast tile', () => {
  const marine = fixture('marine-hourly-all-vars-xove');
  const weather = fixture('forecast-hourly-xove');
  const node = nodeAt({ lat: 43.79, lon: -7.458 });
  const start = parseOpenMeteoGmt(marine.hourly.time[0]!);
  const speeds: readonly ForecastVariable[] = ['currentSpeed', 'windSpeed', 'windGust'];
  const source = { lat: 43.875, lon: -7.4583, km: 9.3, acrossLand: false };
  const group = { fetchedAt: utcMs(1_798_330_800_000), sources: [source] };

  const data = {} as Record<ForecastVariable, Int16Array>;
  for (const name of FORECAST_VARIABLE_NAMES) {
    const { group: g, upstream } = FORECAST_VARIABLES[name];
    const from = g === 'weather' ? weather : marine;
    const offset = from.hourly.time.indexOf(marine.hourly.time[0]!);
    data[name] = Int16Array.from({ length: FORECAST_HOURS }, (_, h) => {
      const v = from.hourly[upstream]![h + Math.max(0, offset)] ?? null;
      // These samples are in km/h; the app always asks for m/s.
      return quantise(name, v !== null && speeds.includes(name) ? v / 3.6 : v);
    });
  }
  const tile: ForecastTile = {
    header: {
      kind: 'forecast',
      id: forecastTileAt(DEFAULT_POINT),
      start,
      hours: FORECAST_HOURS,
      nodes: [node],
      groups: { ocean: group, waves: group, weather: group },
      origin: 'sample',
    },
    data,
  };

  it('survives a round trip with real data', async () => {
    const packed = await gzipBytes(encodeForecastTile(tile));
    expect(packed.length).toBeLessThan(4000);
    const back = decodeForecastTile(await gunzipBytes(packed));
    expect(back).toEqual(tile);
    const t = parseOpenMeteoGmt('2026-12-27T12:00');
    const h = hourIndexIn(back.header, t);
    expect(hourAt(back.header, h)).toBe(t);
    const i = marine.hourly.time.indexOf('2026-12-27T12:00');
    expect(readForecast(back, 'waveHeight', nodeIndexIn(back, node), h)).toBe(
      marine.hourly['wave_height']![i],
    );
  });
  it('reads a gap as null, never as a number', () => {
    expect(quantise('waveHeight', null)).toBe(MISSING);
    expect(quantise('waveHeight', Number.NaN)).toBe(MISSING);
    const last = marine.hourly['wave_height']!.findIndex((v, i) => i > 48 && v === null);
    expect(last).toBeGreaterThan(0);
    expect(readForecast(tile, 'waveHeight', 0, last)).toBeNull();
    expect(readForecast(tile, 'waveHeight', 0, FORECAST_HOURS)).toBeNull();
    expect(readForecast(tile, 'waveHeight', -1, 0)).toBeNull();
  });
  it('asks for at most ten variables per request, so a node costs one call', () => {
    for (const g of ['ocean', 'waves', 'weather'] as const)
      expect(variablesOf(g).length).toBeLessThanOrEqual(10);
  });
  it('knows the units the provider reports', () => {
    const units = { ...marine.hourly_units, ...weather.hourly_units };
    for (const name of FORECAST_VARIABLE_NAMES) {
      const { upstream, unit } = FORECAST_VARIABLES[name];
      expect(units[upstream]).toBe(speeds.includes(name) ? 'km/h' : unit);
    }
    expect(fixture('marine-currents-ms-xove').hourly_units['ocean_current_velocity']).toBe('m/s');
  });
  it('refuses a tile whose lists do not match', () => {
    const bad = {
      ...tile,
      header: { ...tile.header, groups: { ...tile.header.groups, waves: { ...group, sources: [] } } },
    };
    expect(() => decodeForecastTile(encodeForecastTile(bad))).toThrow(/disagree/);
  });
});

describe('ground tiles', () => {
  it('stores depth in steps of 0.1 m and tells land from no data', () => {
    for (const d of [-99.9, -42.2, 0, 23.4, 4967]) expect(decodeDepth(encodeDepth(d))).toBeCloseTo(d, 5);
    expect(decodeDepth(encodeDepth(null))).toBeNull();
    expect(decodeDepth(encodeDepth(-1769))).toBe(-100);
  });
  it('packs ground and zone in one byte', () => {
    const s = packState(1, 2);
    expect([groundState(s), zoneState(s)]).toEqual([1, 2]);
  });
  it('survives a round trip and is not mistaken for a coast tile', () => {
    const tile: SeafloorTile = {
      header: {
        kind: 'seafloor',
        id: groundCellAt(DEFAULT_POINT, 1).tile,
        depthSource: 'emodnet',
        mslAboveLat: 2.35,
        smoothedSource: true,
        seabedScale: 250_000,
        builtAt: utcMs(0),
        attribution: ['EMODnet'],
      },
      depth: Uint16Array.from({ length: GROUND_CELLS }, (_, i) => encodeDepth((i % 700) / 7)),
      slope: new Uint8Array(GROUND_CELLS).fill(54),
      reliefNear: Int8Array.from({ length: GROUND_CELLS }, (_, i) => (i % 200) - 100),
      reliefWide: new Int8Array(GROUND_CELLS),
      seabed: new Uint8Array(GROUND_CELLS).fill(6),
    };
    const bytes = encodeSeafloorTile(tile);
    expect(decodeSeafloorTile(bytes)).toEqual(tile);
    expect(() => decodeCoastTile(bytes)).toThrow();
  });
});
