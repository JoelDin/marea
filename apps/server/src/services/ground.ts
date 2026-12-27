import { buildGroundTiles } from '@marea/bathymetry';
import {
  type BathymetryApi,
  type GroundTileId,
  type UtcMs,
  DAY,
  GALICIA_BOUNDS,
  encodeCoastTile,
  encodeSeafloorTile,
  groundTileBounds,
  gzipBytes,
} from '@marea/shared';
import { type RevalidatingCache } from '../cache/revalidate.ts';
import { ServiceError } from '../upstream/errors.ts';
import { groundSources } from '../upstream/groundSources.ts';
import { type Upstream } from '../upstream/http.ts';
import { type GroundKind, type TileFiles } from './tileFiles.ts';

const BUILDS_AT_ONCE = 2;
/** More than this waiting means nobody would still be there for the last one. */
const LONGEST_QUEUE = 10;
const KEEP_BUILT = 180 * DAY;
/** Without its coastline or seabed a tile works, but it is worth trying again soon. */
const KEEP_INCOMPLETE = DAY;

/** Both files of a tile in one entry: flag, length of the first, first, second. */
function pack(incomplete: boolean, seafloor: Uint8Array, coast: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(5 + seafloor.length + coast.length);
  out[0] = incomplete ? 1 : 0;
  new DataView(out.buffer).setUint32(1, seafloor.length, true);
  out.set(seafloor, 5);
  out.set(coast, 5 + seafloor.length);
  return out;
}
function unpack(kind: GroundKind, body: Uint8Array<ArrayBuffer>): Uint8Array<ArrayBuffer> {
  const end = 5 + new DataView(body.buffer, body.byteOffset, body.byteLength).getUint32(1, true);
  return kind === 'seafloor' ? body.subarray(5, end) : body.subarray(end);
}

export type GroundAnswer =
  | { readonly kind: 'file'; readonly bytes: Uint8Array<ArrayBuffer>; readonly fetchedAt: UtcMs | null }
  /** Inside Galicia and not among the committed files: no sea to score there. */
  | { readonly kind: 'nothing' };

export interface GroundOptions {
  readonly cache: RevalidatingCache;
  readonly upstream: Upstream;
  readonly files: TileFiles;
  readonly now: () => UtcMs;
  /** False in demo and mock modes: there are no samples to build from. */
  readonly canBuild: boolean;
  readonly build?: BathymetryApi['buildGroundTiles'];
}
export class GroundService {
  readonly #o: GroundOptions;
  #running = 0;
  readonly #queue: (() => void)[] = [];
  constructor(options: GroundOptions) {
    this.#o = options;
  }

  async tile(kind: GroundKind, id: GroundTileId, beforeLoad?: () => void): Promise<GroundAnswer> {
    const bytes = await this.#o.files.read(kind, id);
    if (bytes) return { kind: 'file', bytes, fetchedAt: null };
    const b = groundTileBounds(id)!;
    const g = GALICIA_BOUNDS;
    if (b.west < g.east && b.east > g.west && b.south < g.north && b.north > g.south)
      return { kind: 'nothing' };
    if (!this.#o.canBuild) return { kind: 'nothing' };

    const old = await this.#o.cache.peek('groundElsewhere', id);
    const soft = old?.body[0] === 1 ? KEEP_INCOMPLETE : KEEP_BUILT;
    const got = await this.#o.cache.get({
      kind: 'groundElsewhere',
      key: id,
      soft,
      // The ground does not change: any copy is better than waiting.
      hard: 10 * 365 * DAY,
      beforeLoad,
      load: () => this.#build(id),
    });
    return { kind: 'file', bytes: unpack(kind, got.body), fetchedAt: got.fetchedAt };
  }

  async #build(id: GroundTileId): Promise<Uint8Array<ArrayBuffer>> {
    if (this.#running >= BUILDS_AT_ONCE) {
      if (this.#queue.length >= LONGEST_QUEUE)
        throw new ServiceError('rateLimited', 'too many ground tiles', 30);
      await new Promise<void>((start) => this.#queue.push(start));
    } else this.#running++;
    try {
      const { build = buildGroundTiles, upstream, now } = this.#o;
      const { seafloor, coast } = await build(id, groundSources(upstream), now());
      const incomplete = coast.header.maskSource !== 'osm' || seafloor.header.seabedScale === null;
      return pack(
        incomplete,
        await gzipBytes(encodeSeafloorTile(seafloor)),
        await gzipBytes(encodeCoastTile(coast)),
      );
    } catch (e) {
      throw e instanceof ServiceError ? e : new ServiceError('upstreamDown', `ground ${id}: ${String(e)}`);
    } finally {
      // The place passes straight to the next in line.
      const next = this.#queue.shift();
      if (next) next();
      else this.#running--;
    }
  }
}
