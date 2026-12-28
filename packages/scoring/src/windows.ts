/** Section 5.8 of docs/ARCHITECTURE.md: which whole hours to suggest, or an honest "none is better". */
import { scoringConfig } from '@marea/config';
import {
  type BlockReason,
  type CivilDate,
  type FishingWindow,
  type HourVerdict,
  type SafetyOutlook,
  type ScoringApi,
  type ScoringConfig,
  type SpeciesId,
  type UtcMs,
  type WindowSearch,
  BLOCK_REASONS,
  DAY,
  HOUR,
  addHours,
  toCivilDate,
} from '@marea/shared';

/** The little a search needs, so that the ranking can use the numbers of the kernel. */
export interface LightHour {
  readonly t: UtcMs;
  readonly score: number;
  readonly allowed: boolean;
  readonly species: SpeciesId | null;
}
/** Positions [from, to) in the list of hours. */
export interface Run {
  readonly from: number;
  readonly to: number;
  readonly value: number;
}

export function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = s.length >> 1;
  return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
}

const isUsable = (h: LightHour, w: ScoringConfig['windows']) => h.allowed && h.score >= w.minimumScore;

/** With fewer usable hours than this, when to go is the answer. */
const USABLE_SHARE_OF_FLAT_DAY = 0.9;
/**
 * True when no day has an hour clearly better than its others. A day with so few usable hours that they fit in
 * one window is never flat: those hours are already the answer. Nor is a week with hours that may not be used, most
 * often for the sea: "any time is as good" would send people out on the wrong day.
 */
function isFlat(hours: readonly LightHour[], w: ScoringConfig['windows']): boolean {
  if (hours.filter((h) => h.allowed).length < USABLE_SHARE_OF_FLAT_DAY * hours.length) return false;
  const days = new Map<CivilDate, { readonly scores: number[]; allowed: number }>();
  for (const h of hours) {
    if (!h.allowed) continue;
    const date = toCivilDate(h.t);
    const day = days.get(date) ?? { scores: [], allowed: 0 };
    days.set(date, day);
    day.allowed++;
    if (isUsable(h, w)) day.scores.push(h.score);
  }
  return [...days.values()]
    .filter((d) => d.scores.length > 0)
    .every(
      ({ scores, allowed }) =>
        scores.length > w.maxHours &&
        // Conger bites all night and not at noon: its good hours are alike, and the day is not.
        scores.length >= USABLE_SHARE_OF_FLAT_DAY * allowed &&
        Math.max(...scores) - median(scores) < w.flatDayPoints,
    );
}

/** The best runs, best first, or the median of the usable hours when they are all alike, or null for none. */
export function searchRuns(
  hours: readonly LightHour[],
  limit: number,
): { readonly runs: readonly Run[] } | { readonly flat: number } | null {
  const w = scoringConfig().windows;
  const usable = hours.filter((h) => isUsable(h, w));
  if (usable.length === 0) return null;
  if (isFlat(hours, w)) return { flat: Math.round(median(usable.map((h) => h.score))) };

  const runs: Run[] = [];
  for (let from = 0; from < hours.length; from++) {
    let [sum, low, high] = [0, Infinity, -Infinity];
    for (let to = from + 1; to <= Math.min(hours.length, from + w.maxHours); to++) {
      const h = hours[to - 1]!;
      // A window names one fish, so its hours share the species; and they must follow each other.
      if (!isUsable(h, w) || h.species !== hours[from]!.species) break;
      if (h.t !== hours[from]!.t + (to - 1 - from) * HOUR) break;
      sum += h.score;
      low = Math.min(low, h.score);
      high = Math.max(high, h.score);
      if (high - low > w.maxDrop) break;
      const n = to - from;
      if (n >= w.minHours) runs.push({ from, to, value: sum / n + w.lengthBonus * (n - 1) });
    }
  }
  runs.sort((a, b) => b.value - a.value || hours[a.from]!.t - hours[b.from]!.t);
  // Between runs as good as the best one, the first to come leads: its forecast is the surest.
  const tie = scoringConfig().ranking.tiePoints;
  const soonest = runs
    .filter((r) => r.value >= runs[0]!.value - tie)
    .reduce((a, b) => (hours[b.from]!.t + DAY <= hours[a.from]!.t ? b : a));
  runs.unshift(soonest);
  const chosen: Run[] = [];
  const gap = w.minGapHours * HOUR;
  const start = (r: Run) => hours[r.from]!.t;
  const end = (r: Run) => hours[r.to - 1]!.t + HOUR;
  for (const r of runs) {
    if (chosen.length >= limit) break;
    if (chosen.every((c) => start(r) >= end(c) + gap || end(r) + gap <= start(c))) chosen.push(r);
  }
  return { runs: chosen };
}

/** Block reasons by how many hours they stop, most frequent first. */
export function frequentBlocks(hours: readonly (readonly BlockReason[])[]): BlockReason[] {
  const count = new Map<BlockReason, number>();
  for (const blocked of hours) for (const b of blocked) count.set(b, (count.get(b) ?? 0) + 1);
  return [...count]
    .sort((a, b) => b[1] - a[1] || BLOCK_REASONS.indexOf(a[0]) - BLOCK_REASONS.indexOf(b[0]))
    .map(([reason]) => reason);
}

/** One window from the full verdicts of its hours. null if any of them turns out not to be allowed. */
export function windowOf(hours: readonly HourVerdict[]): FishingWindow | null {
  let best: { readonly v: HourVerdict; readonly score: number } | null = null;
  for (const v of hours) {
    if (!v.recommendation.allowed || v.result.kind !== 'scored') return null;
    if (!best || v.result.score > best.score) best = { v, score: v.result.score };
  }
  if (!best || best.v.result.kind !== 'scored') return null;
  // The hour with the worst safety speaks for the window: "go, with care" must not hide in its second hour.
  const levels = ['ok', 'caution', 'unknown', 'danger'] as const;
  const safety = hours
    .map((v) => v.recommendation.safety)
    .reduce((a, b) => (levels.indexOf(b.level) > levels.indexOf(a.level) ? b : a));
  const { result } = best.v;
  return {
    start: hours[0]!.t,
    end: addHours(hours.at(-1)!.t, 1),
    // Of the best hour, as in the lists and on the map: one window must not have two figures.
    score: Math.round(best.score),
    peak: best.v.t,
    species: result.species,
    confidence: result.confidence,
    safety,
    explanation: result.explanation,
  };
}

/**
 * Searches on light numbers and builds the windows from full verdicts, which are asked for only where needed.
 * If a full verdict does not allow an hour the light one did, that hour is dropped and the search runs again.
 */
export function searchWindows(
  hours: readonly LightHour[],
  fullAt: (index: number) => HourVerdict,
  outlook: SafetyOutlook,
  limit: number,
  blocked: () => readonly BlockReason[],
): WindowSearch {
  let light = hours;
  for (;;) {
    const found = searchRuns(light, limit);
    if (found === null) {
      // Hours that may be used and are not worth it are the first thing to say: the rest never had a chance.
      const poor = light.some((h) => h.allowed) ? (['poorConditions'] as const) : [];
      return { kind: 'none', blocked: [...poor, ...blocked()], outlook };
    }
    if ('flat' in found) return { kind: 'flat', level: found.flat };
    const windows: FishingWindow[] = [];
    const refused = new Set<number>();
    for (const r of found.runs) {
      const full = Array.from({ length: r.to - r.from }, (_, i) => fullAt(r.from + i));
      const w = windowOf(full);
      if (w) windows.push(w);
      else full.forEach((v, i) => !v.recommendation.allowed && refused.add(r.from + i));
    }
    if (refused.size === 0) return { kind: 'windows', windows };
    light = light.map((h, i) => (refused.has(i) ? { ...h, allowed: false } : h));
  }
}

export const lightOf = (v: HourVerdict): LightHour => ({
  t: v.t,
  score: v.result.score,
  allowed: v.recommendation.allowed,
  species: v.result.species,
});

export const findWindows: ScoringApi['findWindows'] = (hours, outlook, limit) =>
  searchWindows(
    hours.map(lightOf),
    (i) => hours[i]!,
    outlook,
    limit,
    () => frequentBlocks(hours.map((h) => h.recommendation.blocked)),
  );
