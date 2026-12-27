import { type LatLon } from '@marea/shared';
import { fromArrayBuffer } from 'geotiff';
import { LAT_OFFSETS } from './latOffsets.ts';
import { type Window, cellsPerDegree, colLon, rowLat } from './window.ts';

/** Metres relative to LAT, positive up, one value per cell. NaN = the source has no value. */
export type Elevation = Float32Array;

/**
 * Reads an EMODnet GeoTIFF onto the window by position, not by assuming that the answer has the size asked for.
 * Cells outside the picture keep their value in `into`, so several downloads can fill one window.
 */
export async function decodeEmodnet(tiff: ArrayBuffer, w: Window, into?: Elevation): Promise<Elevation> {
  const out = into ?? new Float32Array(w.rows * w.cols).fill(NaN);
  const image = await (await fromArrayBuffer(tiff)).getImage();
  const [west, south, east, north] = image.getBoundingBox() as [number, number, number, number];
  const width = image.getWidth();
  const height = image.getHeight();
  const step = 1 / cellsPerDegree(w);
  if (
    !(Math.abs((east - west) / width / step - 1) < 0.02) ||
    !(Math.abs((north - south) / height / step - 1) < 0.02)
  ) {
    throw new Error('depth picture has the wrong cell size');
  }
  const raster = (await image.readRasters({ interleave: true })) as unknown as ArrayLike<number>;
  if (raster.length !== width * height) throw new Error('depth picture must have one band');
  const colOf = Array.from({ length: w.cols }, (_, i) =>
    Math.floor(((colLon(w, i) - west) / (east - west)) * width),
  );
  for (let j = 0; j < w.rows; j++) {
    const y = Math.floor(((north - rowLat(w, j)) / (north - south)) * height);
    if (y < 0 || y >= height) continue;
    for (let i = 0; i < w.cols; i++) {
      const x = colOf[i]!;
      if (x < 0 || x >= width) continue;
      const v = raster[y * width + x]!;
      out[j * w.cols + i] = Number.isFinite(v) && Math.abs(v) < 12_000 ? v : NaN;
    }
  }
  return out;
}

/** Mean sea level above LAT for the quarter degree around the point, or null where nobody measured it. */
export const mslAboveLatAt = (p: LatLon): number | null =>
  LAT_OFFSETS[`${(Math.floor(p.lat * 4) / 4).toFixed(2)},${(Math.floor(p.lon * 4) / 4).toFixed(2)}`] ?? null;

/**
 * GEBCO OPeNDAP text (rows from south to north, metres above mean sea level) onto the window, moved to LAT:
 * height above LAT = height above mean sea level + `mslAboveLat`.
 */
export function decodeGebco(text: string, w: Window, mslAboveLat: number): Elevation {
  const rows: number[][] = [];
  const axes = new Map<string, number[]>();
  const lines = text.split(/\r?\n/);
  for (let k = 0; k < lines.length; k++) {
    const line = lines[k]!;
    const row = /^\[(\d+)\](?:\[\d+\])?,\s*(.+)$/.exec(line);
    if (row) rows[Number(row[1])] = row[2]!.split(',').map(Number);
    const axis = /^(?:elevation\.)?(lat|lon)\[\d+\]\s*$/.exec(line);
    if (axis) axes.set(axis[1]!, (lines[++k] ?? '').split(',').map(Number));
  }
  const lat = axes.get('lat');
  const lon = axes.get('lon');
  if (!lat || !lon || lat.length < 2 || lon.length < 2 || rows.length !== lat.length) {
    throw new Error('GEBCO answer is not the expected text');
  }
  if (rows.some((r) => r.length !== lon.length)) throw new Error('GEBCO answer has rows of different length');
  const position = (axis: readonly number[], v: number) => {
    const at = (v - axis[0]!) / (axis[1]! - axis[0]!);
    // Half a cell beyond the last centre is still inside the picture.
    return at < -0.51 || at > axis.length - 0.49 ? null : Math.min(axis.length - 1, Math.max(0, at));
  };
  const out = new Float32Array(w.rows * w.cols).fill(NaN);
  for (let j = 0; j < w.rows; j++) {
    const y = position(lat, rowLat(w, j));
    if (y === null) continue;
    const y0 = Math.min(lat.length - 2, Math.floor(y));
    for (let i = 0; i < w.cols; i++) {
      const x = position(lon, colLon(w, i));
      if (x === null) continue;
      const x0 = Math.min(lon.length - 2, Math.floor(x));
      const fy = y - y0;
      const fx = x - x0;
      const v =
        (rows[y0]![x0]! * (1 - fx) + rows[y0]![x0 + 1]! * fx) * (1 - fy) +
        (rows[y0 + 1]![x0]! * (1 - fx) + rows[y0 + 1]![x0 + 1]! * fx) * fy;
      if (Number.isFinite(v)) out[j * w.cols + i] = v + mslAboveLat;
    }
  }
  return out;
}
