import {
  type CoastTile,
  type GroundTileId,
  type SeafloorTile,
  decodeCoastTile,
  decodeSeafloorTile,
  gunzipBytes,
} from '@marea/shared';
import { CONTOUR_LEVELS } from '../style/levels.ts';
import { contourLines, smooth, soften } from './contours.ts';
import { type GroundRequest, type GroundResponse } from './protocol.ts';
import { depthMosaic, groundPixels } from './tiles.ts';

/** Unpacks ground tiles and draws contours, away from the page: 700,000 depths take tens of milliseconds. */
interface Scope {
  onmessage: ((e: MessageEvent<GroundRequest>) => void) | null;
  postMessage: (message: GroundResponse, transfer: ArrayBuffer[]) => void;
}
const scope = globalThis as unknown as Scope;
const tiles = new Map<GroundTileId, { readonly coast: CoastTile; readonly seafloor: SeafloorTile | null }>();
const unpack = async (b: ArrayBuffer) => gunzipBytes(new Uint8Array(b));

async function handle(m: GroundRequest): Promise<void> {
  switch (m.type) {
    case 'tile':
      try {
        const coast = decodeCoastTile(await unpack(m.coast));
        const seafloor = m.seafloor && decodeSeafloorTile(await unpack(m.seafloor));
        tiles.set(m.id, { coast, seafloor });
        const pixels = groundPixels(m.id, coast, seafloor);
        scope.postMessage({ type: 'tile', pixels }, [
          pixels.relief.buffer,
          pixels.seabed.buffer,
          pixels.exposure.buffer,
        ]);
      } catch {
        scope.postMessage({ type: 'rejected', id: m.id }, []);
      }
      return;
    case 'drop':
      for (const id of m.ids) tiles.delete(id);
      return;
    case 'contours': {
      const whole = new Map(
        m.ids.flatMap((id) => {
          const t = tiles.get(id);
          return t?.seafloor ? [[id, { coast: t.coast, seafloor: t.seafloor }] as const] : [];
        }),
      );
      const raw = depthMosaic(whole);
      const grid = raw && smooth(raw);
      const lines = grid
        ? CONTOUR_LEVELS.flatMap((level) =>
            contourLines(grid, level, 8).map((line) => ({ level, line: soften(line) })),
          )
        : [];
      scope.postMessage({ type: 'contours', job: m.job, lines }, []);
    }
  }
}
// One at a time: contours asked for after a tile must see that tile.
let queue: Promise<void> = Promise.resolve();
scope.onmessage = (e) => {
  queue = queue.then(() => handle(e.data));
};
