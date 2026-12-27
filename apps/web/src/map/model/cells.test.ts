import {
  type ForecastHeader,
  type ForecastTile,
  FORECAST_VARIABLES,
  FORECAST_VARIABLE_NAMES,
  type ForecastVariable,
  forecastTileAt,
  nodeAt,
  parseInstant,
  quantise,
  MISSING,
} from '@marea/shared';
import { describe, expect, it } from 'vitest';
import { formatFor } from '../../i18n/index.ts';
import { cellFeatures } from '../engine/model.ts';
import {
  fieldBounds,
  nodeField,
  readCurrent,
  readTemperature,
  realCells,
  sampleField,
  spread,
} from './cells.ts';

const start = parseInstant('2026-12-27T00:00:00Z');
const point = { lat: 43.79, lon: -7.46 };
const first = nodeAt(point);
const nodes = [first, { row: first.row, col: first.col + 1 }];

function tile(
  values: Partial<Record<ForecastVariable, readonly [number | null, number | null]>>,
): ForecastTile {
  const cell = { lat: 43.8, lon: -7.4, km: 3, acrossLand: false };
  const sources = [cell, { ...cell, km: 6 }];
  const group = { fetchedAt: start, sources };
  const data = Object.fromEntries(
    FORECAST_VARIABLE_NAMES.map((v) => {
      const pair = values[v];
      return [v, Int16Array.from([0, 1].map((i) => (pair ? quantise(v, pair[i]) : MISSING)))];
    }),
  ) as unknown as ForecastTile['data'];
  const header = {
    kind: 'forecast', id: forecastTileAt(point), start, hours: 1, nodes, origin: 'sample',
    groups: { ocean: group, waves: group, weather: group },
  } as ForecastHeader; // prettier-ignore
  return { header, data };
}

describe('model layers', () => {
  it('draws one mark per real cell, however many nodes borrow it', () => {
    const t = tile({ seaTemperature: [14.2, 14.2] });
    expect(realCells([t], 'ocean')).toHaveLength(1);
    const [f] = cellFeatures('temperature', [t], start, formatFor('es'));
    expect(f!.geometry.coordinates).toEqual([-7.4, 43.8]);
    expect(f!.properties['label']).toMatch(/^14,2/);
  });
  it('draws nothing where the value is missing or the cell is on land', () => {
    expect(cellFeatures('waves', [tile({ waveHeight: [1.4, 1.4] })], start, formatFor('es'))).toEqual([]);
    const t = tile({ seaTemperature: [14, 14] });
    expect(cellFeatures('temperature', [t], start, formatFor('es'), () => false)).toEqual([]);
  });
  it('turns wind and waves to where they go', () => {
    const [f] = cellFeatures(
      'wind',
      [tile({ windSpeed: [5, 5], windFrom: [315, 315] })],
      start,
      formatFor('es'),
    );
    expect(f!.properties['towards']).toBe(135);
  });
  it('gives no direction to still water', () => {
    const t = tile({ currentSpeed: [0.05, 0.05], currentTowards: [90, 90] });
    expect(cellFeatures('currents', [t], start, formatFor('es'))[0]!.properties['moving']).toBe(false);
  });
  it('blends opposite currents as vectors, not as degrees', () => {
    const t = tile({ currentSpeed: [1, 1], currentTowards: [350, 10] });
    const f = nodeField([t], start, 2, readCurrent)!;
    const b = fieldBounds(f);
    const uv = [0, 0];
    expect(sampleField(f, { lat: (b.north + b.south) / 2, lon: (b.west + b.east) / 2 }, uv)).toBe(true);
    expect(uv[0]).toBeCloseTo(0, 2);
    expect(uv[1]).toBeGreaterThan(0.9);
  });
  it('has no value outside its nodes, and only stretches over the nearest gap', () => {
    const f = nodeField([tile({ seaTemperature: [15, null] })], start, 1, readTemperature)!;
    expect(sampleField(f, { lat: 40, lon: -7.4 }, [0])).toBe(false);
    expect([...spread(f.values[0]!, f.cols)]).toEqual([15, 15]);
    expect(FORECAST_VARIABLES.seaTemperature.unit).toBe('°C');
  });
});
