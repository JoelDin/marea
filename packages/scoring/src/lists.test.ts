/** findWindows, rankSpots and homeAnswer, on made-up hours whose right answer is known. */
import { scoringConfig } from '@marea/config';
import {
  type BlockReason, type HourVerdict, type RankCandidate, type RankedSpot, type SafetyLevel, type SafetyOutlook,
  type SpeciesId, type WindowSearch, addHours, depthBelowLat, parseInstant, waterDepth,
} from '@marea/shared'; // prettier-ignore
import { describe, expect, it } from 'vitest';
import { findWindows, homeAnswer, rankSpots } from './index.ts';
import { UNKNOWN_GROUND } from './sea.ts';

/** Midnight in Madrid, so that 24 hours are one civil day. */
const t0 = parseInstant('2026-12-27T23:00Z');
const outlook: SafetyOutlook = {
  mode: 'shore', from: t0, to: addHours(t0, 168), hours: { ok: 0, caution: 0, unknown: 0, danger: 168 },
  mainCause: 'waveHeight', exposure: 0.4, worst: null, calmest: null, firstUsable: null, trend: 'steady', waveLimitM: 2.5,
}; // prettier-ignore
interface Made {
  readonly species?: SpeciesId;
  readonly blocked?: readonly BlockReason[];
  readonly level?: SafetyLevel;
}
function verdict(i: number, score: number, m: Made = {}): HourVerdict {
  const { species = 'lubina', blocked = [], level = 'ok' } = m;
  const t = addHours(t0, i);
  return {
    t,
    result: {
      kind: 'scored', t, species, score, factors: [], unknownLimits: [],
      confidence: { value: 60, band: 'medium', causes: [] }, depthNow: waterDepth(8), outOfReach: false,
      explanation: { template: 'average', species, pros: [], cons: [] },
    },
    recommendation: {
      allowed: blocked.length === 0, blocked, season: { state: 'open' },
      safety: { t, mode: 'shore', level, reasons: [], warningsChecked: true },
    },
  }; // prettier-ignore
}
const day = (at: (i: number) => number, m: (i: number) => Made = () => ({}), n = 24) =>
  Array.from({ length: n }, (_, i) => verdict(i, at(i), m(i)));
const windowsOf = (s: WindowSearch) => {
  if (s.kind !== 'windows') throw new Error(s.kind);
  return s.windows.map((w) => [(w.start - t0) / 3_600_000, (w.end - t0) / 3_600_000, w.score]);
};

describe('findWindows', () => {
  it('joins equal hours, up to four, and starts with the earlier of equals', () => {
    const found = findWindows(
      day((i) => (i >= 6 && i < 12 ? 80 : i >= 18 && i < 20 ? 80 : 50)),
      outlook,
      3,
    );
    expect(windowsOf(found)).toEqual([[6, 10, 80], [18, 20, 80], [0, 4, 50]]); // prettier-ignore
  });
  it('does not call flat a day whose good hours are only those of the night', () => {
    const night = findWindows(
      day((i) => (i < 7 || i >= 19 ? 92 : 31)),
      outlook,
      2,
    );
    expect(windowsOf(night)).toEqual([[0, 4, 92], [19, 23, 92]]); // prettier-ignore
    expect(
      findWindows(
        day(() => 72),
        outlook,
        2,
      ),
    ).toEqual({ kind: 'flat', level: 72 });
  });
  it('puts the sooner day first when a later one is no better in practice', () => {
    const at = (later: number) =>
      windowsOf(findWindows(day((i) => (i >= 6 && i < 8 ? 80 : i >= 126 && i < 128 ? later : 50), undefined, 168), outlook, 2)); // prettier-ignore
    expect(at(82)[0]).toEqual([6, 8, 80]);
    expect(at(90)[0]).toEqual([126, 128, 90]);
  });
  it('keeps two hours between windows and never overlaps them', () => {
    const w = windowsOf(
      findWindows(
        day((i) => 60 + ((i * 7) % 20)),
        outlook,
        5,
      ),
    );
    for (const [i, a] of w.entries())
      for (const b of w.slice(i + 1)) expect(b[0]! >= a[1]! + 2 || a[0]! >= b[1]! + 2).toBe(true);
  });
  it('splits at a drop of more than 12 points, at a blocked hour and at another species', () => {
    expect(windowsOf(findWindows(day((i) => (i === 10 ? 90 : i === 11 ? 77 : 45)), outlook, 1))).toEqual([[10, 11, 90]]); // prettier-ignore
    const blocked = day((i) => (i >= 6 && i < 9 ? 80 : 45), (i) => (i === 7 ? { blocked: ['danger'] } : {})); // prettier-ignore
    expect(windowsOf(findWindows(blocked, outlook, 1))).toEqual([[6, 7, 80]]);
    const mixed = day((i) => (i >= 6 && i < 10 ? 80 : 45), (i) => (i >= 8 ? { species: 'sargo' } : {})); // prettier-ignore
    expect(windowsOf(findWindows(mixed, outlook, 1))).toEqual([[6, 8, 80]]);
  });
  it('carries the worst safety of its hours, not that of the best one', () => {
    const found = findWindows(day((i) => (i === 6 ? 81 : i === 7 ? 80 : 45), (i) => (i === 7 ? { level: 'caution' } : {})), outlook, 1); // prettier-ignore
    expect(found.kind === 'windows' && found.windows[0]).toMatchObject({ safety: { level: 'caution' }, peak: addHours(t0, 6) }); // prettier-ignore
  });
  it('says a flat day is flat, but not a day with few usable hours', () => {
    expect(
      findWindows(
        day((i) => 70 + (i % 5)),
        outlook,
        3,
      ),
    ).toEqual({ kind: 'flat', level: 72 });
    const one = day(() => 60, (i) => (i === 9 ? { level: 'caution' } : { blocked: ['danger'] })); // prettier-ignore
    expect(windowsOf(findWindows(one, outlook, 3))).toEqual([[9, 10, 60]]);
  });
  it('never says that any time of the week is as good when most of it is dangerous', () => {
    // One calm morning, and the rest over the limit: the week of the review.
    const calm = (i: number) => i >= 30 && i < 42;
    const week = day(() => 83, (i) => (calm(i) ? {} : { blocked: ['danger'] }), 168); // prettier-ignore
    const found = findWindows(week, outlook, 3);
    expect(found.kind).toBe('windows');
    for (const [start, end] of windowsOf(found)) expect(calm(start!) && calm(end! - 1)).toBe(true);
    const mostlyOpen = day(() => 83, (i) => (i < 40 ? { blocked: ['danger'] } : {}), 168); // prettier-ignore
    expect(findWindows(mostlyOpen, outlook, 3).kind).toBe('windows');
  });
  it('gives the reasons and the outlook when no hour may be recommended', () => {
    const none = day(() => 90, (i) => ({ blocked: i < 20 ? ['danger'] : ['safetyUnknown', 'lowConfidence'] })); // prettier-ignore
    expect(findWindows(none, outlook, 3)).toEqual({ kind: 'none', blocked: ['danger', 'safetyUnknown', 'lowConfidence'], outlook }); // prettier-ignore
    expect(findWindows([], outlook, 3).kind).toBe('none');
    expect(findWindows(day(() => scoringConfig().windows.minimumScore - 1), outlook, 3)).toMatchObject({ kind: 'none', blocked: ['poorConditions'] }); // prettier-ignore
  });
});

describe('rankSpots', () => {
  it('groups by the best of the group, so chains do not grow', () => {
    const r = rankSpots(
      [90, 88, 87, 86, 84, 83, 70].map((score, i) => ({ id: `s${i}`, score, distanceKm: 10 - i })),
    );
    expect(r.groupSizes).toEqual([3, 3, 1]);
    expect(r.spots.map((s) => [s.id, s.tieGroup])).toEqual([['s2', 1], ['s1', 1], ['s0', 1], ['s5', 2], ['s4', 2], ['s3', 2], ['s6', 3]]); // prettier-ignore
  });
  it('puts the spots that need no care first among equals, and only among equals', () => {
    const at = (id: string, score: number, distanceKm: number, care: number) => ({
      id,
      score,
      distanceKm,
      care,
    });
    const r = rankSpots([at('rock', 80, 1, 1), at('quay', 79, 9, 0), at('beach', 60, 2, 0)]);
    expect(r.spots.map((s) => s.id)).toEqual(['quay', 'rock', 'beach']);
  });
  it('orders equals by distance, then confidence, then id', () => {
    const at = (id: string, distanceKm: number, confidence: number) => ({
      id,
      score: 80,
      distanceKm,
      confidence,
    });
    const r = rankSpots([at('c', 5, 50), at('b', 5, 70), at('a', 5, 50), at('z', 1, 10)]);
    expect(r.spots.map((s) => s.id)).toEqual(['z', 'b', 'a', 'c']);
    expect(rankSpots([])).toEqual({ spots: [], groupSizes: [] });
  });
});

describe('homeAnswer', () => {
  const spotOf = (id: string): RankedSpot['spot'] => ({
    id, mode: 'shore', lat: 43.7, lon: -7.5, label: { kind: 'place', placeId: id, name: id }, near: null, tidePortId: 6,
    access: ['unverified'],
  }); // prettier-ignore
  const candidate = (id: string, exposure: number, distanceKm: number): RankCandidate => ({
    spot: spotOf(id),
    ground: { ...UNKNOWN_GROUND, depth: depthBelowLat(6), exposure },
    distanceKm,
  });
  const candidates = [
    candidate('far-inlet', 0.2, 20),
    candidate('cape', 0.9, 2),
    candidate('near-inlet', 0.1, 9),
  ];
  const ranked = (
    id: string,
    tieGroup: number,
    search: WindowSearch,
    blocked: readonly BlockReason[] = [],
  ) => {
    const v = verdict(0, 80, { blocked });
    return { spot: spotOf(id), distanceKm: 1, t: v.t, result: v.result, recommendation: v.recommendation, search, tieGroup } as RankedSpot; // prettier-ignore
  };
  const windows = findWindows(
    day((i) => (i >= 6 && i < 9 ? 85 : 50)),
    outlook,
    1,
  );
  const base = {
    ranked: [],
    groupSizes: [],
    excluded: {},
    outlook,
    candidates,
    coastalWarning: false,
    now: t0,
  };

  it('proposes the first spot with a window, and how many are equivalent', () => {
    const list = [
      ranked('a', 1, { kind: 'flat', level: 80 }),
      ranked('b', 1, windows),
      ranked('c', 2, windows),
    ];
    const go = homeAnswer({ ...base, ranked: list, groupSizes: [41, 9] });
    expect(go).toMatchObject({ kind: 'go', spot: { id: 'b' }, isNow: false, equivalentSpots: 41 });
    const later = homeAnswer({ ...base, ranked: list, groupSizes: [41, 9], now: addHours(t0, 7) });
    expect(later).toMatchObject({ kind: 'go', isNow: true });
  });
  it('says flat when nothing stands out', () => {
    expect(homeAnswer({ ...base, ranked: [ranked('a', 1, { kind: 'flat', level: 72 })], groupSizes: [3] })).toMatchObject({ kind: 'flat', level: 72, equivalentSpots: 3 }); // prettier-ignore
  });
  it('proposes nothing when the hours allowed are all poor, and says why', () => {
    const poor: WindowSearch = { kind: 'none', blocked: ['poorConditions'], outlook };
    expect(homeAnswer({ ...base, ranked: [ranked('a', 1, poor)], groupSizes: [1] })).toMatchObject({ kind: 'nothingSuitable', blocked: ['poorConditions'] }); // prettier-ignore
    expect(homeAnswer({ ...base, excluded: { danger: 9, poorConditions: 1 } })).toMatchObject({ kind: 'nothingSuitable', blocked: ['poorConditions'] }); // prettier-ignore
  });
  it('never proposes a blocked spot, even if one gets into the list', () => {
    const bad = ranked('a', 1, windows, ['danger']);
    expect(homeAnswer({ ...base, ranked: [bad], groupSizes: [1], excluded: { danger: 1 } }).kind).toBe(
      'noSafeWindow',
    );
  });
  it('tells a dangerous week from one with nothing suitable', () => {
    const danger = homeAnswer({ ...base, excluded: { danger: 2, safetyUnknown: 1 } });
    expect(danger).toMatchObject({ kind: 'noSafeWindow', lessExposed: [{ spotId: 'near-inlet' }, { spotId: 'far-inlet' }] }); // prettier-ignore
    if (danger.kind !== 'noSafeWindow') throw new Error();
    // It must never look like a suggestion to go: no index, hour or rank.
    expect(Object.keys(danger.lessExposed[0]!).sort()).toEqual(['distanceKm', 'exposure', 'name', 'near', 'point', 'spotId']); // prettier-ignore
    expect(homeAnswer({ ...base, excluded: { nightFromBoat: 1, lowConfidence: 4 } })).toMatchObject({ kind: 'nothingSuitable', blocked: ['lowConfidence', 'nightFromBoat'] }); // prettier-ignore
    // Doubts about a sea that is dangerous elsewhere are doubts about that sea, not "nothing suitable".
    expect(homeAnswer({ ...base, excluded: { danger: 2, lowConfidence: 4 } })).toMatchObject({
      kind: 'noSafeWindow',
    });
    expect(homeAnswer({ ...base, excluded: { danger: 2, nightFromBoat: 1, lowConfidence: 4 } })).toMatchObject({ kind: 'nothingSuitable', blocked: ['nightFromBoat'] }); // prettier-ignore
    expect(homeAnswer({ ...base, candidates: [] }).kind).toBe('noSpots');
  });
  it('hides the less exposed places under a coastal warning and by boat', () => {
    const at = (more: object) => homeAnswer({ ...base, excluded: { danger: 3 }, ...more });
    expect(at({ coastalWarning: true })).toMatchObject({ lessExposed: [] });
    expect(at({ outlook: { ...outlook, mode: 'boat' } })).toMatchObject({ lessExposed: [] });
  });
});
