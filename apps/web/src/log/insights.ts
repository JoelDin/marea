/**
 * What the user's own log shows. The unit is the day, not the fish: ten mackerel in one morning are one good
 * day. Every figure is "days with a catch, of days written down", blank days included. It describes what
 * happened; it never says why.
 */
import {
  type CatchEntry,
  type MessageKey,
  type SpeciesId,
  MIN_ENTRIES_FOR_INSIGHTS,
  toCivilDate,
} from '@marea/shared';

export const DIMENSIONS = ['tide', 'light', 'waves', 'temperature', 'wind', 'coefficient'] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export interface Group {
  readonly label: MessageKey;
  readonly days: number;
  readonly good: number;
}
export interface Comparison {
  readonly dimension: Dimension;
  readonly groups: readonly Group[];
  /** Group that stands out from the rest by enough to be worth saying, or null. */
  readonly standsOut: Group | null;
}
export type Insights =
  | { readonly kind: 'tooFew'; readonly entries: number; readonly missing: number }
  | {
      readonly kind: 'ready';
      readonly entries: number;
      readonly days: number;
      readonly good: number;
      /** Without blank days (or without good ones) there is nothing to compare with. */
      readonly comparable: boolean;
      readonly comparisons: readonly Comparison[];
      /** Entries whose conditions were not saved: they count as days, not in the comparisons. */
      readonly withoutConditions: number;
      readonly samples: number;
    };

/** Fewer days than this say nothing, and the group is not drawn. */
export const MIN_DAYS_PER_GROUP = 3;
/** To name a difference: this many days on each side and this much between the shares. */
const MIN_DAYS_TO_NAME = 4;
const MIN_GAP = 0.3;

type Conditions = NonNullable<CatchEntry['conditions']>;
/** Upper edges of the bands. The last band has no edge. */
const band = (v: number | null, edges: readonly number[], names: readonly string[]): string | null =>
  v === null
    ? null
    : names[edges.findIndex((e) => v < e) === -1 ? edges.length : edges.findIndex((e) => v < e)]!;

const GROUPS: Readonly<Record<Dimension, readonly string[]>> = {
  tide: ['rising', 'slackHigh', 'falling', 'slackLow'],
  light: ['dawn', 'day', 'dusk', 'night'],
  waves: ['calm', 'moderate', 'rough'],
  temperature: ['cold', 'mild', 'warm'],
  wind: ['light', 'medium', 'strong'],
  coefficient: ['neap', 'middle', 'spring'],
};
const groupOf: Readonly<Record<Dimension, (c: Conditions) => string | null>> = {
  tide: (c) => c.tidePhase,
  light: (c) => c.lightPhase,
  waves: (c) => band(c.waveHeightM, [1, 2], GROUPS.waves),
  temperature: (c) => band(c.seaTemperatureC, [14, 17], GROUPS.temperature),
  // 20 and 39 km/h.
  wind: (c) => band(c.windMs, [20 / 3.6, 39 / 3.6], GROUPS.wind),
  coefficient: (c) => band(c.coefficient, [45, 70], GROUPS.coefficient),
};

export function insightsFrom(all: readonly CatchEntry[], species: SpeciesId | null): Insights {
  // A blank day without a species was a blank day for every species.
  const entries = all.filter(
    (e) => species === null || e.species === species || (e.outcome === 'blank' && e.species === null),
  );
  if (entries.length < MIN_ENTRIES_FOR_INSIGHTS) {
    return { kind: 'tooFew', entries: entries.length, missing: MIN_ENTRIES_FOR_INSIGHTS - entries.length };
  }
  const total = countDays(entries);
  const comparable = total.good > 0 && total.good < total.days;
  const known = entries.filter((e) => e.conditions !== null);
  const comparisons = !comparable
    ? []
    : DIMENSIONS.flatMap((dimension): Comparison[] => {
        const groups = GROUPS[dimension].flatMap((name): Group[] => {
          const count = countDays(known.filter((e) => groupOf[dimension](e.conditions!) === name));
          const label = `log.insight.${dimension}.${name}` as MessageKey;
          return count.days >= MIN_DAYS_PER_GROUP ? [{ label, ...count }] : [];
        });
        // One group alone compares with nothing.
        return groups.length < 2 ? [] : [{ dimension, groups, standsOut: outstanding(groups) }];
      });
  return {
    kind: 'ready',
    entries: entries.length,
    ...total,
    comparable,
    comparisons,
    withoutConditions: entries.length - known.length,
    samples: entries.filter((e) => e.conditions?.origin === 'sample').length,
  };
}

function countDays(entries: readonly CatchEntry[]): { readonly days: number; readonly good: number } {
  const days = new Map<string, boolean>();
  for (const e of entries) {
    const day = toCivilDate(e.caughtAt);
    days.set(day, (days.get(day) ?? false) || e.outcome === 'catch');
  }
  return { days: days.size, good: [...days.values()].filter(Boolean).length };
}

function outstanding(groups: readonly Group[]): Group | null {
  for (const g of [...groups].sort((a, b) => b.good / b.days - a.good / a.days)) {
    const rest = groups.filter((o) => o !== g);
    const days = rest.reduce((n, o) => n + o.days, 0);
    const good = rest.reduce((n, o) => n + o.good, 0);
    const enough = g.days >= MIN_DAYS_TO_NAME && days >= MIN_DAYS_TO_NAME;
    if (enough && g.good / g.days - good / days >= MIN_GAP) return g;
  }
  return null;
}
