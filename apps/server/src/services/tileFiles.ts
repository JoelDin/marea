import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { type GroundTileId } from '@marea/shared';

export type GroundKind = 'seafloor' | 'coast';

/** Reads files made by tools/ground. null when there is none. Ids are checked by the caller. */
export class TileFiles {
  readonly #dir: string;
  constructor(dataDir: string) {
    this.#dir = join(dataDir, 'tiles', 'v1');
  }
  async read(kind: GroundKind, id: GroundTileId): Promise<Uint8Array<ArrayBuffer> | null> {
    try {
      return new Uint8Array(await readFile(join(this.#dir, kind, `${id}.bin`)));
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return null;
      throw e;
    }
  }
}
