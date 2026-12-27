import {
  type Bounds,
  type ScoreFrame,
  type ScoreQuery,
  type UtcMs,
  HOUR,
  SAFETY_LEVELS,
  addHours,
  floorHour,
} from '@marea/shared';
import { scoreQuery } from '../../app/selectors.ts';
import { useApp } from '../../app/store.ts';
import { type ScoreClient } from '../../contracts.ts';
import { type ScoreGlLayer } from '../gl/ScoreLayer.ts';
import { type SpotIndex } from './spotIndex.ts';
import { patchMap, useMap } from './state.ts';

/** At rest this long, the drafts give way to detailed hours (docs/ARCHITECTURE.md 2.5). */
const REST_MS = 120;
/** Outside Galicia tiles are built on demand: a view of Europe must not start hundreds of requests. */
const MIN_ZOOM = 6.5;
/** Kept a little wider than the screen, so that a short pan does not show an edge. */
const MARGIN = 0.06;

export interface ViewOfMap {
  readonly bounds: Bounds;
  readonly zoom: number;
}
const questionKey = (q: ScoreQuery) => `${q.species} ${q.mode} ${q.methods.join()}`;

/**
 * Asks for frames and chooses which two are on screen. At rest: detailed hours around the hand, then drafts of the
 * whole week, so that dragging finds them on the card. While dragging it only moves the blend.
 */
export class FrameController {
  private readonly score: ScoreClient;
  private readonly layer: ScoreGlLayer;
  private readonly spots: SpotIndex;
  private view: ViewOfMap | null = null;
  private stop: (() => void) | null = null;
  private quality: 'draft' | 'full' | null = null;
  private question = '';
  private rest: ReturnType<typeof setTimeout> | undefined;
  private readonly summaries = new Map<UtcMs, { worst: number; low: boolean; index: boolean }>();
  private readonly unsubscribe: (() => void)[] = [];
  private lowConfidence: number;
  private changed = false;

  constructor(score: ScoreClient, layer: ScoreGlLayer, spots: SpotIndex, lowConfidence: number) {
    this.score = score;
    this.layer = layer;
    this.spots = spots;
    this.lowConfidence = lowConfidence;
    this.unsubscribe.push(
      useApp.subscribe((s) => s.time, this.onTime),
      useApp.subscribe((s) => questionKey(scoreQuery(s)), () => this.ask('full')),
      useApp.subscribe((s) => s.now, (now) => {
        layer.dropExpired(now);
        // Horizon and age are counted from `now`: a new hour is a new question.
        if (floorHour(now) !== floorHour(this.askedAt)) this.ask('full');
      }),
    ); // prettier-ignore
  }
  private askedAt: UtcMs = useApp.getState().now;

  setView(view: ViewOfMap): void {
    this.view = view;
    this.ask(useApp.getState().scrubbing ? 'draft' : 'full');
  }
  /** After a lost context: the card holds nothing. */
  restart(): void {
    this.ask('full');
  }
  dispose(): void {
    for (const u of this.unsubscribe) u();
    clearTimeout(this.rest);
    this.stop?.();
    this.stop = null;
  }

  private readonly onTime = (): void => {
    this.showTime();
    clearTimeout(this.rest);
    // Detail again only when the hour asked for has none yet.
    this.rest = setTimeout(() => {
      if (!useApp.getState().scrubbing && !this.hasDetail()) this.ask('full');
    }, REST_MS);
  };
  private hours(): readonly [UtcMs, UtcMs] {
    const { time } = useApp.getState();
    const from = floorHour(time);
    return [from, time === from ? from : addHours(from, 1)];
  }
  private full = new Set<UtcMs>();
  private readonly hasDetail = (): boolean => this.hours().every((t) => this.full.has(t));

  private ask(quality: 'draft' | 'full'): void {
    const view = this.view;
    this.stop?.();
    this.stop = null;
    if (!view || view.zoom < MIN_ZOOM) {
      patchMap({ drawing: false });
      return;
    }
    const app = useApp.getState();
    const query = scoreQuery(app);
    if (questionKey(query) !== this.question) {
      // An index for another species must not stay under the new name, not even while the new one is computed.
      this.question = questionKey(query);
      this.layer.clear();
      this.spots.clear();
      this.summaries.clear();
    }
    if (quality === 'full') this.full = new Set();
    this.quality = quality;
    this.askedAt = app.now;
    const { west, east, south, north } = view.bounds;
    const [dx, dy] = [(east - west) * MARGIN, (north - south) * MARGIN];
    patchMap({ drawing: !this.layer.has(this.hours()[0]), scoreFailed: false });
    try {
      this.stop = this.score.watchGrid(
        {
          view: { west: west - dx, east: east + dx, south: south - dy, north: north + dy },
          zoom: view.zoom,
          quality,
          query,
          around: floorHour(app.time),
        },
        (frame) => this.onFrame(frame, quality),
        () => patchMap({ drawing: false, scoreFailed: this.layer.hours().length === 0 }),
      );
    } catch {
      patchMap({ drawing: false, scoreFailed: true });
    }
  }

  private onFrame(frame: ScoreFrame, quality: 'draft' | 'full'): void {
    this.layer.upload(frame);
    this.spots.read(frame);
    this.summarise(frame);
    this.score.recycle(frame);
    if (quality === 'full' && !frame.partial) this.full.add(frame.t);
    this.showTime();
    this.announce();
    const [from, to] = this.hours();
    // Both hours around the hand are drawn in detail: now the rest of the week, coarser.
    if (
      quality === 'full' &&
      this.quality === 'full' &&
      this.full.has(from) &&
      this.full.has(addHours(to, to === from ? 1 : 0))
    )
      this.ask('draft');
  }
  private summarise(f: ScoreFrame): void {
    let worst = 0;
    let low = 0;
    let sea = 0;
    let index = false;
    for (let i = 0; i < f.flags.length; i++) {
      const flag = f.flags[i]!;
      if ((flag & 15) !== 0) continue;
      // Unknown and danger, the two upper levels, are hatched instead.
      index ||= (flag & 32) === 0;
      if ((flag & 64) !== 0) continue;
      sea++;
      worst = Math.max(worst, (flag >> 4) & 3);
      if (f.confidence[i]! < this.lowConfidence) low++;
    }
    this.summaries.set(f.t, { worst, low: low > sea * 0.02, index });
  }
  /** Marks and legend follow frames at most once per animation frame. */
  private announce(): void {
    if (this.changed) return;
    this.changed = true;
    requestAnimationFrame(() => {
      this.changed = false;
      patchMap({ frames: useMap.getState().frames + 1 });
    });
  }

  private showTime(): void {
    const { time } = useApp.getState();
    const from = floorHour(time);
    const mix = (time - from) / HOUR;
    const next = mix === 0 ? from : addHours(from, 1);
    if (this.layer.has(from) || this.layer.has(next)) {
      this.layer.show(from, next, mix);
      const a = this.summaries.get(from);
      const b = this.summaries.get(next) ?? a;
      patchMap({
        shownHour: null,
        drawing: false,
        scoreFailed: false,
        worst: SAFETY_LEVELS[Math.max(a?.worst ?? 0, b?.worst ?? 0)] ?? 'ok',
        anyLowConfidence: (a?.low ?? false) || (b?.low ?? false),
        anyIndex: (a?.index ?? false) || (b?.index ?? false),
      });
      return;
    }
    // Not computed yet: the nearest hour stays, and the screen says which one it is.
    let nearest: UtcMs | null = null;
    for (const t of this.layer.hours())
      if (nearest === null || Math.abs(t - time) < Math.abs(nearest - time)) nearest = t;
    if (nearest !== null) this.layer.show(nearest, nearest, 0);
    patchMap({ shownHour: nearest });
  }
}
