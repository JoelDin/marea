import {
  type ExpressionSpecification,
  type FilterSpecification,
  type LayerSpecification,
  type StyleSpecification,
} from 'maplibre-gl';
import { type MapTokens } from './tokens.ts';

/** Sources filled by code. All start empty, so the style is complete before any data arrives. */
export const DATA_SOURCES = [
  'contours', 'isotherms', 'places', 'zones', 'cells-temperature', 'cells-currents', 'cells-waves', 'cells-wind', 'marks',
] as const; // prettier-ignore
export type DataSource = (typeof DATA_SOURCES)[number];
export const BASE_SOURCE = 'base';
export const MAP_FONT = 'Marea Map';
const FONT = [MAP_FONT];

/** Layers drawn by code go just before these marks. Marks draw nothing. */
export const SLOT = { ground: 'slot-ground', colour: 'slot-colour', movement: 'slot-movement' } as const;
const slot = (id: string): LayerSpecification => ({
  id,
  type: 'background',
  layout: { visibility: 'none' },
  paint: { 'background-opacity': 0 },
});

const name: ExpressionSpecification = ['coalesce', ['get', 'name:gl'], ['get', 'name']];
const road = (id: string, classes: readonly string[], minzoom: number, t: MapTokens, width: number) =>
  ({
    id,
    type: 'line',
    source: BASE_SOURCE,
    'source-layer': 'transportation',
    minzoom,
    filter: [
      'all',
      ['match', ['get', 'class'], [...classes], true, false],
      ['!=', ['get', 'brunnel'], 'tunnel'],
    ] as unknown as FilterSpecification,
    layout: { 'line-cap': 'round', 'line-join': 'round' },
    paint: {
      'line-color': t.road,
      'line-width': ['interpolate', ['linear'], ['zoom'], minzoom, width, 16, width * 3],
    },
  }) satisfies LayerSpecification;

const halo = (t: MapTokens, colour: string) => ({
  'text-color': colour,
  'text-halo-color': t.halo,
  'text-halo-width': 2,
});
/** Metres to CSS pixels at this latitude: a line offset in metres needs an exponential in the zoom. */
const metres = (value: ExpressionSpecification, lat = 43): ExpressionSpecification => {
  const perPixel = 78271.517 * Math.cos((lat * Math.PI) / 180);
  return [
    'interpolate',
    ['exponential', 2],
    ['zoom'],
    0,
    ['/', value, perPixel],
    22,
    ['/', value, perPixel / 2 ** 22],
  ];
};
const closed: FilterSpecification = ['==', ['get', 'effect'], 'closed'];
const restricted: FilterSpecification = ['==', ['get', 'effect'], 'restricted'];
const levelIn = (levels: readonly number[]): FilterSpecification =>
  ['in', ['get', 'level'], ['literal', [...levels]]] as unknown as FilterSpecification;

const contourWidth = (
  id: string,
  levels: readonly number[],
  minzoom: number,
  index: boolean,
  t: MapTokens,
) => {
  const base = { type: 'line', source: 'contours', minzoom, filter: levelIn(levels) } as const;
  const layout = { 'line-join': 'round', 'line-cap': 'round' } as const;
  const width = index ? 1.75 : 1;
  return [
    {
      ...base,
      id: `${id}-casing`,
      layout,
      paint: { 'line-color': t.halo, 'line-width': width + 2, 'line-opacity': 0.55 },
    },
    { ...base, id, layout, paint: { 'line-color': index ? t.contourIndex : t.contour, 'line-width': width } },
  ] satisfies LayerSpecification[];
};

/**
 * The whole chart, in the order of DESIGN.md 4.1. There is no land layer: OpenStreetMap tiles describe water,
 * so land is the page behind a transparent canvas, and roads and names are drawn over it.
 */
export function buildStyle(
  t: MapTokens,
  options: { readonly tiles: string | null; readonly origin: string },
): StyleSpecification {
  const empty = { type: 'geojson', data: { type: 'FeatureCollection', features: [] } } as const;
  const base = { source: BASE_SOURCE } as const;
  const onBase: LayerSpecification[] = [
    {
      id: 'water',
      type: 'fill',
      ...base,
      'source-layer': 'water',
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      paint: { 'fill-color': t.sea },
    },
  ];
  const lines: LayerSpecification[] = [
    {
      id: 'river',
      type: 'line',
      ...base,
      'source-layer': 'waterway',
      minzoom: 11,
      filter: ['!=', ['get', 'brunnel'], 'tunnel'],
      paint: { 'line-color': t.contour, 'line-width': 1, 'line-opacity': 0.6 },
    },
    road('road-minor', ['minor', 'service', 'track'], 14, t, 0.8),
    road('road-tertiary', ['tertiary'], 12.5, t, 1),
    road('road-secondary', ['secondary'], 11.5, t, 1),
    road('road-primary', ['primary', 'trunk'], 11, t, 1.2),
    road('road-motorway', ['motorway'], 11, t, 1.6),
    {
      id: 'pier',
      type: 'line',
      ...base,
      'source-layer': 'transportation',
      minzoom: 13,
      filter: ['==', ['get', 'class'], 'pier'],
      paint: { 'line-color': t.coast, 'line-width': 1.5 },
    },
    {
      id: 'border',
      type: 'line',
      ...base,
      'source-layer': 'boundary',
      filter: ['all', ['==', ['get', 'admin_level'], 2], ['!=', ['get', 'maritime'], 1]],
      paint: { 'line-color': t.road, 'line-width': 1.5, 'line-dasharray': [4, 3] },
    },
    {
      id: 'lake-edge',
      type: 'line',
      ...base,
      'source-layer': 'water',
      minzoom: 11,
      filter: ['!=', ['get', 'class'], 'ocean'],
      paint: { 'line-color': t.coast, 'line-width': 1 },
    },
    {
      id: 'coast',
      type: 'line',
      ...base,
      'source-layer': 'water',
      filter: ['==', ['get', 'class'], 'ocean'],
      layout: { 'line-join': 'round' },
      paint: {
        'line-color': t.coast,
        'line-width': ['interpolate', ['linear'], ['zoom'], 7, 1, 10, 1.75, 13, 2.25],
      },
    },
  ];
  const labels: LayerSpecification[] = [
    {
      id: 'sea-name',
      type: 'symbol',
      ...base,
      'source-layer': 'water_name',
      filter: ['==', ['geometry-type'], 'Point'],
      layout: {
        'text-field': name,
        'text-font': FONT,
        'text-size': 16,
        'text-letter-spacing': 0.06,
        'text-max-width': 8,
      },
      paint: halo(t, t.labelSea),
    },
    {
      id: 'sea-name-line',
      type: 'symbol',
      ...base,
      'source-layer': 'water_name',
      filter: ['==', ['geometry-type'], 'LineString'],
      layout: {
        'text-field': name,
        'text-font': FONT,
        'text-size': 16,
        'text-letter-spacing': 0.06,
        'symbol-placement': 'line-center',
      },
      paint: halo(t, t.labelSea),
    },
    {
      id: 'village',
      type: 'symbol',
      ...base,
      'source-layer': 'place',
      minzoom: 12,
      filter: ['match', ['get', 'class'], ['village', 'hamlet'], true, false],
      layout: {
        'text-field': name,
        'text-font': FONT,
        'text-size': 14,
        'icon-image': 'town',
        'text-anchor': 'left',
        'text-offset': [0.5, 0],
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: halo(t, t.label),
    },
    {
      id: 'town',
      type: 'symbol',
      ...base,
      'source-layer': 'place',
      minzoom: 7,
      filter: ['match', ['get', 'class'], ['city', 'town'], true, false],
      layout: {
        'text-field': name,
        'text-font': FONT,
        'text-size': 15,
        'icon-image': 'town',
        'text-anchor': 'left',
        'text-offset': [0.5, 0],
        'symbol-sort-key': ['get', 'rank'],
      },
      paint: halo(t, t.label),
    },
  ];
  const own = (list: readonly LayerSpecification[]) => list;
  return {
    version: 8,
    name: 'Marea',
    'font-faces': { [MAP_FONT]: `${options.origin}/map/sofia-sans-600.woff2` },
    sources: {
      ...(options.tiles ? { [BASE_SOURCE]: { type: 'vector', url: options.tiles } } : {}),
      ...Object.fromEntries(DATA_SOURCES.map((s) => [s, empty])),
    },
    layers: [
      ...(options.tiles ? onBase : []),
      slot(SLOT.ground),
      slot(SLOT.colour),
      ...own([
        {
          id: 'isotherm',
          type: 'line',
          source: 'isotherms',
          layout: { 'line-join': 'round' },
          paint: { 'line-color': t.halo, 'line-width': 1.25 },
        },
        ...contourWidth('contour-shallow', [5, 10], 12, false, t),
        ...contourWidth('contour-middle', [20, 30], 10, false, t),
        ...contourWidth('contour-deep', [200], 7, false, t),
        ...contourWidth('contour-index', [50, 100], 7, true, t),
      ]),
      ...(options.tiles ? lines : []),
      ...own([
        {
          id: 'zone-hatch',
          type: 'fill',
          source: 'zones',
          filter: closed,
          paint: { 'fill-pattern': 'zone-hatch' },
        },
        {
          id: 'zone-ticks',
          type: 'line',
          source: 'zones',
          filter: closed,
          minzoom: 10,
          paint: { 'line-color': t.zone, 'line-width': 5, 'line-offset': 3, 'line-dasharray': [0.25, 1.6] },
        },
        {
          id: 'zone-edge',
          type: 'line',
          source: 'zones',
          filter: closed,
          paint: { 'line-color': t.zone, 'line-width': 2 },
        },
        {
          id: 'zone-margin',
          type: 'line',
          source: 'zones',
          filter: closed,
          minzoom: 10.5,
          layout: { 'line-join': 'round' },
          paint: {
            'line-color': t.zone,
            'line-width': 1.25,
            'line-dasharray': [4, 3],
            'line-offset': metres(['*', -1, ['get', 'marginM']]),
          },
        },
        {
          id: 'zone-restricted',
          type: 'line',
          source: 'zones',
          filter: restricted,
          paint: { 'line-color': t.zone, 'line-width': 2, 'line-dasharray': [3, 2] },
        },
      ]),
      slot(SLOT.movement),
      ...own([
        {
          id: 'arrow-current',
          type: 'symbol',
          source: 'cells-currents',
          layout: {
            'icon-image': ['case', ['get', 'moving'], 'arrow-current', ''],
            'icon-rotate': ['get', 'towards'],
            'icon-rotation-alignment': 'map',
            'icon-size': ['interpolate', ['linear'], ['get', 'strength'], 0, 0.7, 1, 1.25],
            'icon-allow-overlap': true,
            'text-field': ['get', 'label'],
            'text-font': FONT,
            'text-size': 15,
            'text-variable-anchor': ['top', 'bottom', 'right', 'left'],
            'text-radial-offset': 1.9,
            'text-optional': true,
          },
          paint: halo(t, t.flow),
        },
        {
          id: 'arrow-wave',
          type: 'symbol',
          source: 'cells-waves',
          layout: {
            'icon-image': 'arrow-wave',
            'icon-rotate': ['get', 'towards'],
            'icon-rotation-alignment': 'map',
            'icon-size': ['interpolate', ['linear'], ['get', 'strength'], 0, 0.6, 1, 1.4],
            'icon-allow-overlap': true,
            'text-field': ['get', 'label'],
            'text-font': FONT,
            'text-size': 15,
            'text-variable-anchor': ['top', 'bottom', 'right', 'left'],
            'text-radial-offset': 1.7,
            'text-optional': true,
          },
          paint: halo(t, t.flow),
        },
        {
          id: 'arrow-wind',
          type: 'symbol',
          source: 'cells-wind',
          layout: {
            'icon-image': 'arrow-wind',
            'icon-rotate': ['get', 'towards'],
            'icon-rotation-alignment': 'map',
            'icon-allow-overlap': true,
            'text-field': ['get', 'label'],
            'text-font': FONT,
            'text-size': 15,
            'text-offset': [0, 2.1],
            'text-optional': true,
          },
          paint: halo(t, t.flow),
        },
        {
          id: 'contour-label',
          type: 'symbol',
          source: 'contours',
          minzoom: 9,
          filter: [
            'step', ['zoom'], levelIn([50, 100, 200]), 10, levelIn([20, 30, 50, 100, 200]), 12, ['literal', true],
          ] as unknown as FilterSpecification, // prettier-ignore
          layout: {
            'symbol-placement': 'line',
            'symbol-spacing': 320,
            'text-field': ['to-string', ['get', 'level']],
            'text-font': FONT,
            'text-size': 14,
          },
          paint: halo(t, t.contourIndex),
        },
        {
          id: 'temperature-label',
          type: 'symbol',
          source: 'cells-temperature',
          // Above the point: arrows and crests stand on it.
          layout: {
            'text-field': ['get', 'label'],
            'text-font': FONT,
            'text-size': 15,
            'text-offset': [0, -1.9],
          },
          paint: halo(t, t.label),
        },
        {
          id: 'zone-label',
          type: 'symbol',
          source: 'zones',
          minzoom: 11,
          layout: { 'text-field': ['get', 'label'], 'text-font': FONT, 'text-size': 14, 'text-max-width': 9 },
          paint: halo(t, t.zone),
        },
        {
          id: 'place',
          type: 'symbol',
          source: 'places',
          minzoom: 11,
          layout: {
            'text-field': ['get', 'name'],
            'text-font': FONT,
            'text-size': 14,
            'text-max-width': 8,
            'symbol-sort-key': ['get', 'order'],
            'text-variable-anchor': ['bottom', 'top', 'left', 'right'],
            'text-radial-offset': 0.4,
            'text-padding': 6,
          },
          paint: halo(t, t.label),
        },
      ]),
      {
        // Seen from a boat: where the harbours are, and nothing about launching from them.
        id: 'harbour',
        type: 'symbol',
        source: 'places',
        minzoom: 8.5,
        filter: ['==', ['get', 'kind'], 'port'],
        layout: {
          visibility: 'none',
          'icon-image': 'harbour',
          'text-field': ['step', ['zoom'], '', 11, ['get', 'name']],
          'text-font': FONT,
          'text-size': 14,
          'text-max-width': 8,
          'text-variable-anchor': ['left', 'right', 'top', 'bottom'],
          'text-radial-offset': 0.9,
          'text-optional': true,
        },
        paint: halo(t, t.label),
      },
      ...(options.tiles ? labels : []),
      // The spots and the panels belong to the page. These invisible squares keep the names of the map from under them.
      {
        id: 'mark',
        type: 'symbol',
        source: 'marks',
        layout: {
          'icon-image': 'blank',
          'icon-allow-overlap': true,
          'icon-padding': 0,
        },
        paint: { 'icon-opacity': 0 },
      },
    ],
  };
}
