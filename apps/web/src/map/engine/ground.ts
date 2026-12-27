import {
  type Bounds,
  type GroundLevel,
  type GroundTileId,
  type LatLon,
  GALICIA_BOUNDS,
  groundCellAt,
  groundTilesFor,
  inBounds,
} from '@marea/shared';
import { type DataClient } from '../../contracts.ts';
import { type Line } from '../ground/contours.ts';
import { type GroundRequest, type GroundResponse } from '../ground/protocol.ts';
import { ENCLOSED } from '../ground/tiles.ts';
import { type GroundStore } from '../gl/GroundLayer.ts';

/** From here the 115 m tiles; farther out, the 460 m ones already have cells of a few pixels. */
const FINE_ZOOM = 11;
const MAX_TILES = 30;
/** The clients of data and score wait as long before asking again for what failed. */
export const RETRY_MS = 60_000;

export interface GroundNeeds {
  /** Contours, tint or seabed: needs the depth files too. */
  readonly depth: boolean;
  /** Only the coast, for our own base map or to know where water is enclosed. */
  readonly coast: boolean;
}
/** Loads ground tiles of the view, unpacks them in a worker and keeps textures and contours up to date. */
export class GroundController {
  private readonly data: DataClient;
  private readonly store: GroundStore;
  private readonly onContours: (lines: readonly { readonly level: number; readonly line: Line }[]) => void;
  private readonly onTiles: () => void;
  private worker: Worker | null = null;
  /** Tiles unpacked, or on their way. `depth` says whether the depth file came too. */
  private readonly tiles = new Map<
    GroundTileId,
    { depth: boolean; ready: boolean; exposure: Uint8Array | null }
  >();
  private readonly missing = new Set<GroundTileId>();
  private wanted: readonly GroundTileId[] = [];
  private retry: ReturnType<typeof setTimeout> | undefined;
  private job = 0;
  private drawnFor = '';
  private timer: ReturnType<typeof setTimeout> | undefined;
  private needs: GroundNeeds = { depth: false, coast: false };
  private view: { bounds: Bounds; zoom: number } | null = null;

  constructor(
    data: DataClient,
    store: GroundStore,
    onContours: (lines: readonly { readonly level: number; readonly line: Line }[]) => void,
    onTiles: () => void,
  ) {
    this.data = data;
    this.store = store;
    this.onContours = onContours;
    this.onTiles = onTiles;
  }
  private start(): Worker {
    if (this.worker) return this.worker;
    const w = new Worker(new URL('../ground/ground.worker.ts', import.meta.url), {
      type: 'module',
      name: 'ground',
    });
    w.onmessage = (e: MessageEvent<GroundResponse>) => this.onMessage(e.data);
    return (this.worker = w);
  }
  private send(m: GroundRequest): void {
    // Copied, not transferred: the scoring workers may be using the same bytes.
    this.start().postMessage(m);
  }
  dispose(): void {
    clearTimeout(this.timer);
    clearTimeout(this.retry);
    this.worker?.terminate();
    this.worker = null;
  }
  /** After a lost context every texture must be made again. */
  restart(): void {
    this.tiles.clear();
    this.drawnFor = '';
    this.update();
  }
  require(needs: GroundNeeds): void {
    if (needs.depth === this.needs.depth && needs.coast === this.needs.coast) return;
    this.needs = needs;
    this.update();
  }
  setView(bounds: Bounds, zoom: number): void {
    this.view = { bounds, zoom };
    this.update();
  }
  /** 0 on land or closed water, 1 in the open sea; null when the tile is not here. */
  exposureAt(p: LatLon): number | null {
    for (const level of [0, 1] as const) {
      const cell = groundCellAt(p, level);
      const e = this.tiles.get(cell.tile)?.exposure?.[cell.index];
      if (e !== undefined) return e / 255;
    }
    return null;
  }
  /** Whether enough of the view is inner ría or harbour to say so. */
  hasEnclosed(): boolean {
    if (!this.view) return false;
    const { west, east, south, north } = this.view.bounds;
    let [water, enclosed] = [0, 0];
    for (let i = 0; i < 900; i++) {
      const e = this.exposureAt({
        lon: west + (((i % 30) + 0.5) / 30) * (east - west),
        lat: south + ((Math.floor(i / 30) + 0.5) / 30) * (north - south),
      });
      if (e === null || e === 0) continue;
      water++;
      if (e < ENCLOSED) enclosed++;
    }
    return enclosed > 4 && enclosed > water * 0.04;
  }

  private update(): void {
    if (!this.view || (!this.needs.depth && !this.needs.coast)) return;
    const { bounds, zoom } = this.view;
    const level: GroundLevel = zoom >= FINE_ZOOM ? 0 : 1;
    const centre = { lat: (bounds.north + bounds.south) / 2, lon: (bounds.east + bounds.west) / 2 };
    // Outside Galicia each tile is built on demand, so only what is looked at closely.
    if (!inBounds(centre, GALICIA_BOUNDS) && zoom < 9) return;
    const ids = groundTilesFor(bounds, level);
    if (ids.length > MAX_TILES) return;
    this.wanted = ids;
    for (const id of ids) void this.load(id);
    this.trim();
    this.later();
  }
  private async load(id: GroundTileId): Promise<void> {
    const depth = this.needs.depth;
    const old = this.tiles.get(id);
    if (this.missing.has(id) || (old && (old.depth || !depth))) return;
    this.tiles.set(id, { depth, ready: false, exposure: old?.exposure ?? null });
    const [coast, seafloor] = await Promise.all([
      this.data.groundBytes('coast', id),
      depth ? this.data.groundBytes('seafloor', id) : null,
    ]);
    // An empty file means there is no such tile: nothing to draw there and nothing to ask again.
    const absent = coast.ok
      ? coast.value.byteLength === 0
      : coast.error.code === 'notFound' || coast.error.code === 'outsideCoverage';
    if (!coast.ok || absent) {
      this.tiles.delete(id);
      if (absent) this.missing.add(id);
      else this.retryLater();
      this.later();
      return;
    }
    if (seafloor && !seafloor.ok) {
      this.tiles.set(id, { depth: false, ready: false, exposure: null });
      if (seafloor.error.retryable) this.retryLater();
    }
    this.send({
      type: 'tile',
      id,
      coast: coast.value,
      seafloor: seafloor?.ok && seafloor.value.byteLength > 0 ? seafloor.value : null,
    });
  }
  private retryLater(): void {
    this.retry ??= setTimeout(() => {
      this.retry = undefined;
      this.update();
    }, RETRY_MS);
  }
  private onMessage(m: GroundResponse): void {
    switch (m.type) {
      case 'tile': {
        const t = this.tiles.get(m.pixels.id);
        if (!t) return;
        this.tiles.set(m.pixels.id, { ...t, ready: true, exposure: m.pixels.exposure });
        this.store.add(m.pixels);
        this.onTiles();
        this.later();
        return;
      }
      case 'rejected':
        this.tiles.delete(m.id);
        this.missing.add(m.id);
        return;
      case 'contours':
        if (m.job === this.job) this.onContours(m.lines);
    }
  }
  /** Contours once the tiles stop arriving, and again if a late one comes. */
  private later(): void {
    if (!this.needs.depth) return;
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const ids = this.wanted.filter((id) => this.tiles.get(id)?.ready);
      const key = ids.join();
      if (ids.length === 0 || key === this.drawnFor) return;
      this.drawnFor = key;
      this.send({ type: 'contours', job: ++this.job, ids });
    }, 80);
  }
  /** Least recently wanted first. About 0.35 MB each on the card. */
  private trim(): void {
    for (const id of this.wanted) {
      const t = this.tiles.get(id);
      if (t) {
        this.tiles.delete(id);
        this.tiles.set(id, t);
      }
    }
    const extra = [...this.tiles]
      .filter(([id, t]) => t.ready && !this.wanted.includes(id))
      .slice(0, Math.max(0, this.tiles.size - 40));
    for (const [id] of extra) {
      this.tiles.delete(id);
      this.store.drop(id);
    }
    if (extra.length) this.send({ type: 'drop', ids: extra.map(([id]) => id) });
  }
}
