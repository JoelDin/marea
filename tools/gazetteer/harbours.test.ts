import { describe, expect, it } from 'vitest';
import { HARBOURS_QUERY, parseHarbours } from './harbours.ts';

const way = (id: number, lat: number, tags: Record<string, string>) => ({
  type: 'way',
  id,
  center: { lat, lon: -7.44 },
  tags,
});

describe('harbours of OpenStreetMap', () => {
  it('keeps one entry for each harbour, and prefers the village harbour to the industrial one', () => {
    const found = parseHarbours({
      elements: [
        way(1, 43.711, { name: 'Porto de San Cibrao', landuse: 'industrial' }),
        way(2, 43.699, { name: 'Porto de San Cibrao', landuse: 'harbour' }),
      ],
    });
    expect(found).toEqual([{ id: 'osm-w2', names: ['Porto de San Cibrao'], lat: 43.699, lon: -7.44 }]);
  });
  it('puts the Galician name first and keeps the others for the search', () => {
    const [p] = parseHarbours({
      elements: [
        way(3, 43.3, {
          name: 'Porto de Malpica de Bergantiños;Porto de Malpica',
          'name:es': 'Puerto de Malpica',
        }),
      ],
    });
    expect(p!.names).toEqual(['Porto de Malpica de Bergantiños', 'Porto de Malpica', 'Puerto de Malpica']);
  });
  it('leaves out marinas and commercial ports', () => {
    const names = ['Porto Deportivo de Foz', 'Porto da Coruña', 'Porto Exterior da Coruña', 'Marina Coruña'];
    expect(parseHarbours({ elements: names.map((name, i) => way(i, 43.3, { name })) })).toEqual([]);
  });
  it('does not ask for mountain passes, and refuses an error page', () => {
    expect(HARBOURS_QUERY).not.toContain('mountain_pass');
    expect(() => parseHarbours({ remark: 'runtime error' })).toThrow();
  });
});
