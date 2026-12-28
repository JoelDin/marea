import {
  type LatLon,
  type RankedSpot,
  type SafetyLevel,
  type UtcMs,
  distanceKm,
  floorHour,
  worstSafety,
  addHours,
} from '@marea/shared';
import { rankSpots } from '@marea/scoring';
import { type SpotKind } from './kinds.tsx';
import { type SpotIndex, type SpotReading } from '../engine/spotIndex.ts';

export interface SpotPlace {
  readonly id: string;
  readonly point: LatLon;
  readonly name: string;
  readonly favourite: boolean;
  readonly kind?: SpotKind | null;
  /** The named place it was made from. */
  readonly placeId?: string | null;
}
export interface Mark extends SpotPlace {
  /** Equal numbers are equivalent. null: danger, not recommended or the chosen spot outside the list. */
  readonly rank: number | null;
  readonly score: number | null;
  readonly low: boolean;
  readonly safety: SafetyLevel;
  /** Carries the pennant: the spot of the plate, or the first one when the plate proposes none. */
  readonly best: boolean;
  /**
   * The plate proposes it for hours that are not on the hand: which ones, in words. Its index is then that of those
   * hours: a figure beside a date belongs to that date.
   */
  readonly later: string | null;
  readonly chosen: boolean;
  /** The hour may be recommended there. */
  readonly allowed: boolean;
  /** A harbour out of the list: a reference point, with no number and no index. */
  readonly quiet: boolean;
}
/** Same place for the user: the panel may hold rounded coordinates. */
export const samePlace = (a: LatLon, b: LatLon): boolean => distanceKm(a, b) < 0.06;

/** Reading of both hours around the hand: the index of the nearer one, the worse safety of the two. */
export function readingAt(index: SpotIndex, id: string, time: UtcMs): SpotReading | null {
  const from = floorHour(time);
  const a = index.at(id, from);
  if (time === from) return a;
  const b = index.at(id, addHours(from, 1));
  if (!a || !b) return a ?? b;
  const near = time - from < 1_800_000 ? a : b;
  return { ...near, safety: worstSafety([a.safety, b.safety]), allowed: a.allowed && b.allowed };
}

export interface Choice {
  readonly spots: readonly SpotPlace[];
  readonly index: SpotIndex;
  readonly time: UtcMs;
  readonly centre: LatLon;
  /** Only when the hand is on the present hour: the numbers on the map must be those of the list. */
  readonly ranking: readonly RankedSpot[] | null;
  readonly chosen: LatLon | null;
  readonly lowConfidence: number;
  /** What the plate proposes. `start` is null when no hour stands out. */
  readonly proposal?: {
    readonly id: string;
    readonly start: UtcMs | null;
    readonly end: UtcMs | null;
    readonly hours: string;
    /** Index of those hours. */
    readonly score?: number | null;
    readonly low?: boolean;
  } | null;
  /** What the open sheet says of the chosen spot. */
  readonly exact?: SpotReading | null;
}
/** After every spot with something to say. */
const HARBOURS = 2000;
const quietly = (m: Mark): Mark => ({ ...m, quiet: true, rank: null, score: null });

/** Marks in order of importance: the chosen one, that of the plate, then by rank, then dangerous places. */
export function chooseMarks(c: Choice): Mark[] {
  const read = c.spots.flatMap((s) => {
    const chosen = c.chosen !== null && samePlace(c.chosen, s.point);
    const cell = readingAt(c.index, s.id, c.time);
    const r =
      chosen && c.exact ? { ...c.exact, safety: worstSafety([c.exact.safety, cell?.safety ?? 'ok']) } : cell;
    return r || chosen || s.kind === 'port' || s.id === c.proposal?.id ? [{ s, r, chosen }] : [];
  });
  const listed = new Map(c.ranking?.map((r) => [r.spot.id, r]));
  const inList = read.some((x) => listed.has(x.s.id));
  const usable = read.filter(({ s, r }) => r?.allowed && (!inList || listed.has(s.id)));
  const ranks = new Map(
    inList
      ? usable.map(({ s }) => [s.id, listed.get(s.id)!.tieGroup])
      : rankSpots(
          usable.map(({ s, r }) => ({
            id: s.id,
            score: r!.score,
            distanceKm: distanceKm(c.centre, s.point),
          })),
        ).spots.map((x) => [x.id, x.tieGroup]),
  );
  const all = read.map(({ s, r, chosen }): Mark => {
    const listedAs = listed.get(s.id);
    const confidence = listedAs?.result.confidence.value ?? r?.confidence ?? 0;
    const safety = r?.safety ?? 'unknown';
    const bad = safety === 'danger' || safety === 'unknown';
    return {
      ...s,
      rank: bad ? null : (ranks.get(s.id) ?? null),
      score: bad ? null : (listedAs?.result.score ?? r?.score ?? null),
      low: confidence < c.lowConfidence,
      safety,
      best: false,
      later: null,
      chosen,
      allowed: r?.allowed ?? false,
      quiet: false,
    };
  });
  const weight = (m: Mark) =>
    m.chosen
      ? -1
      : m.id === c.proposal?.id
        ? 0
        : m.rank !== null
          ? m.rank
          : m.safety === 'danger'
            ? 1000
            : m.kind === 'port'
              ? HARBOURS
              : Infinity;
  const sorted = all
    .filter((m) => Number.isFinite(weight(m)))
    .map((m) => (weight(m) === HARBOURS ? quietly(m) : m))
    .sort(
      (a, b) =>
        weight(a) - weight(b) ||
        (b.score ?? 0) - (a.score ?? 0) ||
        distanceKm(c.centre, a.point) - distanceKm(c.centre, b.point),
    );
  // One pennant only, and never on a spot other than the one the plate names.
  const { id, start = null, end = null, hours = '' } = c.proposal ?? {};
  const first = id === undefined ? sorted.find((m) => m.rank === 1) : sorted.find((m) => m.id === id);
  const waits = start !== null && end !== null && !(c.time >= start && c.time < end);
  const dated = (m: Mark): Mark =>
    m.score === null
      ? { ...m, later: hours }
      : { ...m, later: hours, rank: null, score: c.proposal?.score ?? null, low: c.proposal?.low ?? false };
  return sorted.map((m) => (m === first ? { ...(waits ? dated(m) : m), best: true } : m));
}

export type LabelSide = 'right' | 'left' | 'below' | 'above';
export interface Placed {
  readonly mark: Mark;
  readonly x: number;
  readonly y: number;
  /** Side of the label; null when there is no room for it. */
  readonly label: LabelSide | null;
  /** Room taken by the mark and its label, from the point, for the names of the map to keep out. */
  readonly room: readonly Box[];
}
export interface Box { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number } // prettier-ignore
export const hits = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** Half the touch area: two targets never overlap. */
const HALF = 22;

/**
 * The more important mark keeps its place; the other loses its label first, and then itself. The chosen spot and
 * that of the plate always say their name: their label has four sides to go to, and less important marks make way.
 */
export function layout(
  marks: readonly Mark[],
  project: (p: LatLon) => { readonly x: number; readonly y: number },
  area: Box,
  options: {
    readonly max: number;
    /** Harbours beside those: 0 leaves them out. */
    readonly harbours?: number;
    readonly names: boolean;
    readonly covered: readonly Box[];
    /** Size of the text against the usual one: discs and labels grow with it. */
    readonly text?: number;
  },
): Placed[] {
  const em = options.text ?? 1;
  const half = Math.max(HALF, HALF * em);
  const radius = (m: Mark) => (m.quiet ? 11 : 17) * em;
  const labelBox = (mark: Mark, x: number, y: number, side: LabelSide): Box => {
    const named = options.names || mark.chosen || mark.best;
    const name = named ? mark.name.length * 7.4 : 0;
    const words = Math.max(Math.min(150, name), mark.later ? mark.later.length * 6.6 : 0);
    const w = (14 + words + (mark.score === null ? 0 : 26)) * em;
    const h = (13 + (name > 150 ? 8 : 0) + (mark.later ? 8 : 0)) * em;
    const gap = (mark.quiet ? 11 : 16) * em;
    // The pennant stands on its point and leaves the side below free.
    const top = mark.best ? 46 * em : gap;
    switch (side) {
      case 'right':
        return { x0: x + gap, x1: x + gap + w, y0: y - h, y1: y + h };
      case 'left':
        return { x0: x - gap - w, x1: x - gap, y0: y - h, y1: y + h };
      case 'below':
        return { x0: x - w / 2, x1: x + w / 2, y0: y + gap, y1: y + gap + 2 * h };
      case 'above':
        return { x0: x - w / 2, x1: x + w / 2, y0: y - top - 2 * h, y1: y - top };
    }
  };
  const free = (b: Box) =>
    b.x0 > area.x0 &&
    b.x1 < area.x1 &&
    b.y0 > area.y0 &&
    b.y1 < area.y1 &&
    !options.covered.some((c) => hits(c, b));
  const points = marks.map((m) => project(m.point));
  const discs: Box[] = [];
  const labels: Box[] = [];
  const kept: { mark: Mark; x: number; y: number; disc: Box; label: LabelSide | null }[] = [];
  let [numbered, quiet] = [0, 0];
  for (const [i, given] of marks.entries()) {
    // A harbour too many for the list is still a harbour.
    const full = numbered >= options.max;
    const mark = full && given.kind === 'port' && !given.quiet ? quietly(given) : given;
    if (mark.quiet ? quiet >= (options.harbours ?? 0) : full) continue;
    const seen = radius(mark);
    const { x, y } = points[i]!;
    if (x < area.x0 + 14 || x > area.x1 - 14 || y < area.y0 + 14 || y > area.y1 - 14) continue;
    const disc = { x0: x - half, x1: x + half, y0: y - half, y1: y + half };
    const drawn = { x0: x - seen, x1: x + seen, y0: y - seen, y1: y + seen };
    if (
      discs.some((d) => hits(d, disc)) ||
      labels.some((l) => hits(l, drawn)) ||
      options.covered.some((c) => hits(c, drawn))
    )
      continue;
    discs.push(disc);
    if (mark.quiet) quiet++;
    else numbered++;
    let label: LabelSide | null = null;
    if (mark.chosen || mark.best) {
      const sides = (['right', 'left', 'below', 'above'] as const).filter((s) => {
        const b = labelBox(mark, x, y, s);
        return free(b) && !labels.some((l) => hits(l, b)) && !discs.some((d) => d !== disc && hits(d, b));
      });
      // Of the sides with room, the one that hides the fewest of the other spots.
      const lost = (s: LabelSide) => {
        const b = labelBox(mark, x, y, s);
        return points.filter(
          (p, k) =>
            k !== i &&
            marks[k]!.rank !== null &&
            p.x > b.x0 - seen &&
            p.x < b.x1 + seen &&
            p.y > b.y0 - seen &&
            p.y < b.y1 + seen,
        ).length;
      };
      for (const s of sides) if (label === null || lost(s) < lost(label)) label = s;
      if (label) labels.push(labelBox(mark, x, y, label));
    }
    kept.push({ mark, x, y, disc, label });
  }
  return kept.map(({ mark, x, y, disc, label }) => {
    let side = label;
    if (!side && (mark.score !== null || options.names))
      for (const s of ['right', 'left'] as const) {
        const box = labelBox(mark, x, y, s);
        if (!free(box) || discs.some((d) => d !== disc && hits(d, box)) || labels.some((l) => hits(l, box)))
          continue;
        labels.push(box);
        side = s;
        break;
      }
    const seen = radius(mark);
    const pennant = { x0: x - 19 * em, x1: x + 19 * em, y0: y - 46 * em, y1: y };
    const own = mark.best ? pennant : { x0: x - seen, x1: x + seen, y0: y - seen, y1: y + seen };
    // The drawing of the kind of place, at the foot on the left.
    const kind = mark.kind && !mark.quiet ? [{ x0: x - 24 * em, x1: x, y0: y, y1: y + 24 * em }] : [];
    return { mark, x, y, label: side, room: [own, ...kind, ...(side ? [labelBox(mark, x, y, side)] : [])] };
  });
}
/** Points that cover some boxes with squares of `side`, for things that only know how to avoid squares. */
export function tiles(
  boxes: readonly Box[],
  area: Box,
  side: number,
): { readonly x: number; readonly y: number }[] {
  return boxes.flatMap((b) => {
    const [x0, x1] = [Math.max(b.x0, area.x0), Math.min(b.x1, area.x1)];
    const [y0, y1] = [Math.max(b.y0, area.y0), Math.min(b.y1, area.y1)];
    if (x1 <= x0 || y1 <= y0) return [];
    const along = (from: number, to: number) => {
      const n = Math.ceil((to - from) / side);
      const step = n > 1 ? (to - from - side) / (n - 1) : 0;
      return Array.from({ length: n }, (_, i) => (n > 1 ? from + side / 2 + i * step : (from + to) / 2));
    };
    const rows = along(y0, y1);
    return along(x0, x1).flatMap((x) => rows.map((y) => ({ x, y })));
  });
}
