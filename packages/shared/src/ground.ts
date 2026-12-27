import {
  type Container,
  ContainerError,
  type LayerData,
  decodeContainer,
  encodeContainer,
} from './container.ts';
import { GROUND_TILE_SIZE, type GroundTileId, isGroundTileId } from './geo.ts';
import { type DepthBelowLat, depthBelowLat } from './units.ts';
import { parseOrThrow, z, zUtcMs } from './zod.ts';

export const GROUND_CELLS = GROUND_TILE_SIZE ** 2;
const zGroundId = z.custom<GroundTileId>((v) => typeof v === 'string' && isGroundTileId(v), 'bad tile id');

// ---- Seafloor: only EMODnet or GEBCO data, CC BY 4.0. Never add anything derived from OpenStreetMap. ----

export const SEABED_CLASSES = ['unknown', 'mud', 'sand', 'muddySand', 'coarse', 'mixed', 'rock'] as const;
export type SeabedClass = (typeof SEABED_CLASSES)[number];

export const zSeafloorHeader = z.object({
  kind: z.literal('seafloor'),
  id: zGroundId,
  depthSource: z.enum(['emodnet', 'gebco']),
  /** GEBCO depths were converted from mean sea level with `mslAboveLat`; without an offset the tile is not built. */
  mslAboveLat: z.nullable(z.number().check(z.minimum(0), z.maximum(10))),
  /** True where the survey behind the grid is a smoothed contour model (EMODnet source 291701). */
  smoothedSource: z.boolean(),
  seabedScale: z.nullable(z.int()),
  builtAt: zUtcMs,
  attribution: z.array(z.string()),
});
export type SeafloorHeader = z.infer<typeof zSeafloorHeader>;

/** Fixed encodings. value = stored * step + offset. */
export const SEAFLOOR_LAYERS = {
  /** Depth below LAT, metres, 0.1 m steps from -100 (land up to 100 m) to 6453. 65535 = no data. */
  depth: { type: 'u16', step: 0.1, offset: -100 },
  /** Degrees, 0 to 12.75. */
  slope: { type: 'u8', step: 0.05, offset: 0 },
  /** Metres shallower (+) or deeper (-) than the mean within about 300 m. */
  reliefNear: { type: 'i8', step: 0.25, offset: 0 },
  /** Same within about 1 km. */
  reliefWide: { type: 'i8', step: 0.5, offset: 0 },
  /** Index into SEABED_CLASSES. */
  seabed: { type: 'u8', step: 1, offset: 0 },
} as const;
export type SeafloorLayer = keyof typeof SEAFLOOR_LAYERS;
export const NO_DEPTH = 65535;

export interface SeafloorTile {
  readonly header: SeafloorHeader;
  readonly depth: Uint16Array;
  readonly slope: Uint8Array;
  readonly reliefNear: Int8Array;
  readonly reliefWide: Int8Array;
  readonly seabed: Uint8Array;
}

// ---- Coast: derived from OpenStreetMap, ODbL. Kept in its own files with its own notice. ----

export const zCoastHeader = z.object({
  kind: z.literal('coast'),
  id: zGroundId,
  /** `depthSign` = Overpass failed and the coast is the zero line of the depth grid. Lowers confidence. */
  maskSource: z.enum(['osm', 'depthSign']),
  /** False outside Galicia: the app then says it knows no zones there, not that there are none. */
  zonesCovered: z.boolean(),
  builtAt: zUtcMs,
  attribution: z.array(z.string()),
});
export type CoastHeader = z.infer<typeof zCoastHeader>;

export const GROUND_STATE = { land: 0, sea: 1, drying: 2 } as const;
export const ZONE_STATE = { none: 0, margin: 1, closed: 2 } as const;

export const COAST_LAYERS = {
  /** GROUND_STATE | ZONE_STATE << 2. */
  state: { type: 'u8', step: 1, offset: 0 },
  /** Metres to land, 100 m steps, 255 = 25.5 km or more. */
  shoreDistance: { type: 'u8', step: 100, offset: 0 },
  /** Bearing TOWARDS the mean shore within 1 km of the nearest shore cell, 1.5 degree steps, 255 = none. */
  shoreBearing: { type: 'u8', step: 1.5, offset: 0 },
  /** 0 = closed harbour or inner ria, 255 = open sea: share of 16 directions with 10 km of water. */
  exposure: { type: 'u8', step: 1 / 255, offset: 0 },
  /** 0 to 255: how strongly the nearest coast sticks out. */
  headland: { type: 'u8', step: 1 / 255, offset: 0 },
} as const;
export type CoastLayer = keyof typeof COAST_LAYERS;

export interface CoastTile {
  readonly header: CoastHeader;
  readonly state: Uint8Array;
  readonly shoreDistance: Uint8Array;
  readonly shoreBearing: Uint8Array;
  readonly exposure: Uint8Array;
  readonly headland: Uint8Array;
}

export const NO_BEARING = 255;
export const packState = (ground: number, zone: number): number => ground | (zone << 2);
export const groundState = (packed: number): number => packed & 3;
export const zoneState = (packed: number): number => (packed >> 2) & 3;

/** Null for no data. Land gives a negative depth: check the coast state first. */
export const decodeDepth = (raw: number): DepthBelowLat | null =>
  raw === NO_DEPTH ? null : depthBelowLat(Math.round(raw - 1000) / 10);
export const encodeDepth = (depth: number | null): number =>
  depth === null || !Number.isFinite(depth)
    ? NO_DEPTH
    : Math.min(NO_DEPTH - 1, Math.max(0, Math.round((depth + 100) * 10)));

const layerList = (tile: SeafloorTile | CoastTile, names: readonly string[]) =>
  names.map((name) => ({
    name,
    data: (tile as unknown as Record<string, LayerData>)[name]!,
    stride: GROUND_TILE_SIZE,
  }));

export const encodeSeafloorTile = (t: SeafloorTile) =>
  encodeContainer(t.header, layerList(t, Object.keys(SEAFLOOR_LAYERS)));
export const encodeCoastTile = (t: CoastTile) =>
  encodeContainer(t.header, layerList(t, Object.keys(COAST_LAYERS)));

const CTORS = { u8: Uint8Array, i8: Int8Array, u16: Uint16Array } as const;
function pick(c: Container<unknown>, layers: Record<string, { type: keyof typeof CTORS }>) {
  const out: Record<string, LayerData> = {};
  for (const [name, { type }] of Object.entries(layers)) {
    const data = c.layers.get(name);
    if (!(data instanceof CTORS[type]) || data.length !== GROUND_CELLS) {
      throw new ContainerError(`ground layer ${name} is missing or has the wrong size`);
    }
    out[name] = data;
  }
  return out;
}
export function decodeSeafloorTile(bytes: Uint8Array): SeafloorTile {
  const c = decodeContainer(bytes);
  const header = parseOrThrow(zSeafloorHeader, c.header, 'seafloor header');
  return { header, ...pick(c, SEAFLOOR_LAYERS) } as unknown as SeafloorTile;
}
export function decodeCoastTile(bytes: Uint8Array): CoastTile {
  const c = decodeContainer(bytes);
  const header = parseOrThrow(zCoastHeader, c.header, 'coast header');
  return { header, ...pick(c, COAST_LAYERS) } as unknown as CoastTile;
}
