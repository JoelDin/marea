import {
  type LatLon,
  type ScoreFrame,
  type UtcMs,
  NO_SCORE,
  mercatorX,
  mercatorY,
  unpackFlags,
} from '@marea/shared';

export interface SpotReading {
  readonly score: number;
  readonly confidence: number;
  readonly safety: 'ok' | 'caution' | 'unknown' | 'danger';
  readonly allowed: boolean;
}
/**
 * The index of each spot at each hour, read from the frames as they pass: when the hand moves, the marks move with
 * the tint and nothing is computed again. A frame cell is at most 440 m wide at the zooms where spots are drawn.
 */
export class SpotIndex {
  private points: ReadonlyMap<string, LatLon> = new Map();
  private readonly hours = new Map<
    UtcMs,
    { readonly k: number; readonly epoch: number; readonly at: Map<string, number> }
  >();

  setSpots(points: ReadonlyMap<string, LatLon>): void {
    this.points = points;
    this.hours.clear();
  }
  clear(): void {
    this.hours.clear();
  }
  read(frame: ScoreFrame): void {
    const { grid: g, score, confidence, flags, t } = frame;
    const old = this.hours.get(t);
    const at = old?.at ?? new Map<string, number>();
    const n = 2 ** g.k;
    for (const [id, p] of this.points) {
      const col = Math.floor(mercatorX(p.lon) * n) - g.x0;
      const row = Math.floor(mercatorY(p.lat) * n) - g.y0;
      if (col < 0 || row < 0 || col >= g.cols || row >= g.rows) continue;
      const i = this.seaCell(frame, col, row);
      if (i >= 0) at.set(id, score[i]! | (confidence[i]! << 8) | (flags[i]! << 16));
      else at.delete(id);
    }
    this.hours.set(t, { k: g.k, epoch: frame.epoch, at });
  }
  /** The cell of the spot, or the closest of its eight neighbours when that one counts as land. */
  private seaCell({ grid: g, score, flags }: ScoreFrame, col: number, row: number): number {
    const good = (c: number, r: number) => {
      if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return -1;
      const i = r * g.cols + c;
      return (flags[i]! & 15) === 0 && score[i] !== NO_SCORE ? i : -1;
    };
    const own = good(col, row);
    if (own >= 0) return own;
    for (const [dc, dr] of [[0, -1], [1, 0], [0, 1], [-1, 0], [1, -1], [1, 1], [-1, 1], [-1, -1]] as const) {
      const i = good(col + dc, row + dr);
      if (i >= 0) return i;
    } // prettier-ignore
    return -1;
  }
  at(id: string, t: UtcMs): SpotReading | null {
    const v = this.hours.get(t)?.at.get(id);
    if (v === undefined) return null;
    const f = unpackFlags(v >> 16);
    return {
      score: v & 255,
      confidence: (v >> 8) & 255,
      safety: f.safety,
      allowed: !f.notRecommended && f.safety !== 'danger' && f.safety !== 'unknown',
    };
  }
}
