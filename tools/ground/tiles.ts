import { mkdir, readdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import {
  CREDITS,
  SEABED_SCALE,
  type Window,
  coarseWindow,
  coarsenCoast,
  coarsenSeafloor,
  coastFields,
  coastTile,
  decodeEmodnet,
  isSmoothedSource,
  landFromCoastline,
  mslAboveLatAt,
  parseCoastline,
  parseSeabed,
  rasterSeabed,
  rasterZones,
  seafloorFields,
  seafloorTile,
  cellIndex,
  tileWindow,
  windowBounds,
  windowOf,
} from '@marea/bathymetry';
import { zones } from '@marea/config';
import {
  GALICIA_BOUNDS,
  type GroundLevel,
  type GroundTileId,
  encodeCoastTile,
  encodeSeafloorTile,
  groundTilesFor,
  utcMs,
} from '@marea/shared';
import { type Options, TILES, json } from './raw.ts';
import { AREA, coastlineFile, depthFiles, seabedFiles } from './sources.ts';

/** 12 nautical miles. Farther out nothing is scored. */
export const OFFSHORE_LIMIT_M = 22_224;

function step<T>(name: string, work: () => T): T {
  const t = performance.now();
  const result = work();
  console.log(`  ${name}: ${Math.round(performance.now() - t)} ms`);
  return result;
}
/** Level 9 gzip without a time stamp: the same input always gives the same file. */
const pack = (bytes: Uint8Array) => gzipSync(bytes, { level: 9 });

/** Tiles of Galicia with water inside the 12 miles. */
function tilesWithSea(level: GroundLevel, w: Window, distance: Float32Array): GroundTileId[] {
  const inside = {
    ...GALICIA_BOUNDS,
    // Do not count the tiles that only share an edge with the box.
    east: GALICIA_BOUNDS.east - 1e-6,
    south: GALICIA_BOUNDS.south + 1e-6,
  };
  return groundTilesFor(inside, level).filter((id) => {
    const t = tileWindow(id);
    const b = windowBounds(w);
    const own = windowBounds(t);
    if (own.south < b.south || own.north > b.north || own.west < b.west || own.east > b.east) return false;
    for (let j = 0; j < t.rows; j++) {
      for (let i = 0; i < t.cols; i++) {
        const lat = own.north - ((j + 0.5) / t.rows) * (own.north - own.south);
        const lon = own.west + ((i + 0.5) / t.cols) * (own.east - own.west);
        if (lon < GALICIA_BOUNDS.west || lon > GALICIA_BOUNDS.east || lat < GALICIA_BOUNDS.south) continue;
        const d = distance[cellIndex(w, { lat, lon })]!;
        if (d > 0 && d <= OFFSHORE_LIMIT_M) return true;
      }
    }
    return false;
  });
}

export async function buildTiles(options: Options): Promise<void> {
  console.log('Ground tiles');
  const depth = await depthFiles(options);
  const seabed = await seabedFiles(options);
  const coastline = await coastlineFile(options);
  const builtAt = utcMs(Math.max(...[...depth, ...seabed, coastline].map((f) => f.at)));

  const fine = windowOf(AREA, 0);
  const elevation = new Float32Array(fine.rows * fine.cols).fill(NaN);
  for (const { bytes } of depth) {
    const { buffer, byteOffset, byteLength } = bytes;
    await decodeEmodnet(buffer.slice(byteOffset, byteOffset + byteLength), fine, elevation);
  }
  const holes = elevation.reduce((n, v) => n + (Number.isNaN(v) ? 1 : 0), 0);
  if (holes > 0) console.warn(`  ${holes} cells without depth`);

  const seabedGrid = step('seabed', () =>
    rasterSeabed(
      seabed.flatMap((f) => parseSeabed(json(f.bytes))),
      fine,
    ),
  );
  const seafloor0 = step('slope and relief', () => seafloorFields(elevation, seabedGrid, fine));
  const land = step('land', () => landFromCoastline(parseCoastline(json(coastline.bytes)), fine, elevation));
  const closed = step('closed zones', () => rasterZones(zones(), fine));
  const coast0 = step('shore distance, bearing, exposure', () => coastFields(land, closed, elevation, fine));

  const levels = [
    { level: 0, window: fine, seafloor: seafloor0, coast: coast0 },
    {
      level: 1,
      window: coarseWindow(fine),
      seafloor: coarsenSeafloor(seafloor0, fine),
      coast: coarsenCoast(coast0, fine),
    },
  ] as const;

  for (const kind of ['seafloor', 'coast']) await mkdir(join(TILES, kind), { recursive: true });
  const written = new Set<string>();
  const sizes = { seafloor: 0, coast: 0 };
  // Level 1 first: the opening view needs it.
  for (const { level, window, seafloor, coast } of [...levels].reverse()) {
    const ids = tilesWithSea(level, fine, coast0.shoreDistance);
    for (const id of ids) {
      const b = windowBounds(tileWindow(id));
      const centre = { lat: (b.north + b.south) / 2, lon: (b.west + b.east) / 2 };
      const files = {
        seafloor: encodeSeafloorTile(
          seafloorTile(seafloor, window, id, {
            depthSource: 'emodnet',
            mslAboveLat: mslAboveLatAt(centre),
            smoothedSource: isSmoothedSource(centre),
            seabedScale: SEABED_SCALE,
            builtAt,
            attribution: [CREDITS.emodnet, CREDITS.geology],
          }),
        ),
        coast: encodeCoastTile(
          coastTile(coast, window, id, {
            maskSource: 'osm',
            zonesCovered: true,
            builtAt,
            attribution: [CREDITS.osm],
          }),
        ),
      };
      for (const kind of ['seafloor', 'coast'] as const) {
        const bytes = pack(files[kind]);
        sizes[kind] += bytes.length;
        written.add(`${kind}/${id}.bin`);
        await writeFile(join(TILES, kind, `${id}.bin`), bytes);
      }
    }
    console.log(`  level ${level}: ${ids.length} tiles`);
  }
  for (const kind of ['seafloor', 'coast']) {
    for (const name of await readdir(join(TILES, kind))) {
      if (name.endsWith('.bin') && !written.has(`${kind}/${name}`)) await rm(join(TILES, kind, name));
    }
  }
  console.log(
    `  seafloor ${Math.round(sizes.seafloor / 1024)} KB, coast ${Math.round(sizes.coast / 1024)} KB`,
  );
}
