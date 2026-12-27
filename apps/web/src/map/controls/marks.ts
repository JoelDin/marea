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
import { type SpotIndex, type SpotReading } from '../engine/spotIndex.ts';

export interface SpotPlace {
  readonly id: string;
  readonly point: LatLon;
  readonly name: string;
  readonly favourite: boolean;
}
export interface Mark extends SpotPlace {
  /** Equal numbers are equivalent. null: danger, not recommended or the chosen spot outside the list. */
  readonly rank: number | null;
  readonly score: number | null;
  readonly low: boolean;
  readonly safety: SafetyLevel;
  readonly best: boolean;
  readonly chosen: boolean;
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
  /** What the open sheet says of the chosen spot. */
  readonly exact?: SpotReading | null;
}
/** Marks in order of importance: the chosen one, then by rank, then dangerous places. */
export function chooseMarks(c: Choice): Mark[] {
  const read = c.spots.flatMap((s) => {
    const chosen = c.chosen !== null && samePlace(c.chosen, s.point);
    const cell = readingAt(c.index, s.id, c.time);
    const r =
      chosen && c.exact ? { ...c.exact, safety: worstSafety([c.exact.safety, cell?.safety ?? 'ok']) } : cell;
    return r || chosen ? [{ s, r, chosen }] : [];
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
  const marks = read.map(({ s, r, chosen }): Mark => {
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
      chosen,
    };
  });
  const weight = (m: Mark) =>
    m.chosen ? -1 : m.rank !== null ? m.rank : m.safety === 'danger' ? 1000 : Infinity;
  const sorted = marks
    .filter((m) => Number.isFinite(weight(m)))
    .sort(
      (a, b) =>
        weight(a) - weight(b) ||
        (b.score ?? 0) - (a.score ?? 0) ||
        distanceKm(c.centre, a.point) - distanceKm(c.centre, b.point),
    );
  const first = sorted.find((m) => m.rank === 1);
  return sorted.map((m) => (m === first ? { ...m, best: true } : m));
}

export interface Placed {
  readonly mark: Mark;
  readonly x: number;
  readonly y: number;
  /** Side of the label; null when there is no room for it. */
  readonly label: 'right' | 'left' | null;
}
export interface Box { readonly x0: number; readonly y0: number; readonly x1: number; readonly y1: number } // prettier-ignore
const hits = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
/** Half the touch area: two targets never overlap. */
const HALF = 22;

/** The more important mark keeps its place; the other loses its label first, and then itself. */
export function layout(
  marks: readonly Mark[],
  project: (p: LatLon) => { readonly x: number; readonly y: number },
  area: Box,
  options: { readonly max: number; readonly names: boolean; readonly covered: readonly Box[] },
): Placed[] {
  const discs: Box[] = [];
  const labels: Box[] = [];
  const kept: { mark: Mark; x: number; y: number }[] = [];
  for (const mark of marks) {
    if (kept.length >= options.max) break;
    const { x, y } = project(mark.point);
    if (x < area.x0 + 14 || x > area.x1 - 14 || y < area.y0 + 14 || y > area.y1 - 14) continue;
    const disc = { x0: x - HALF, x1: x + HALF, y0: y - HALF, y1: y + HALF };
    if (
      discs.some((d) => hits(d, disc)) ||
      options.covered.some((c) => hits(c, { x0: x - 17, x1: x + 17, y0: y - 17, y1: y + 17 }))
    )
      continue;
    discs.push(disc);
    kept.push({ mark, x, y });
  }
  return kept.map(({ mark, x, y }) => {
    const name = options.names || mark.chosen;
    const width = 14 + (name ? Math.min(150, mark.name.length * 7.4) : 0) + (mark.score === null ? 0 : 26);
    const wants = mark.score !== null || name;
    for (const side of ['right', 'left'] as const) {
      const box = {
        x0: side === 'right' ? x + 16 : x - 16 - width,
        x1: side === 'right' ? x + 16 + width : x - 16,
        y0: y - 13,
        y1: y + 13,
      };
      const own = { x0: x - HALF, x1: x + HALF, y0: y - HALF, y1: y + HALF };
      const others = discs.filter((d) => d.x0 !== own.x0 || d.y0 !== own.y0);
      const inside = box.x0 > area.x0 && box.x1 < area.x1 && !options.covered.some((c) => hits(c, box));
      if (!wants || !inside || others.some((d) => hits(d, box)) || labels.some((l) => hits(l, box))) continue;
      labels.push(box);
      return { mark, x, y, label: side };
    }
    return { mark, x, y, label: null };
  });
}
