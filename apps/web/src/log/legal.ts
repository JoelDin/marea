import {
  type CatchEntry,
  type Regulation,
  type SpeciesId,
  type UtcMs,
  GALICIA_BOUNDS,
  inBounds,
  regulationStatus,
} from '@marea/shared';

type SizeRule = Regulation & { readonly rule: Extract<Regulation['rule'], { kind: 'minimumSize' }> };
export type DeclareRule = Regulation & {
  readonly rule: Extract<Regulation['rule'], { kind: 'declareCatch' }>;
};
export interface SizeCheck {
  readonly rule: SizeRule;
  /** The text read has ended: shown as a precaution. */
  readonly unconfirmed: boolean;
  /** null = the measure the rule needs was not written down. */
  readonly under: boolean | null;
}
export type SizeAdvice =
  /** Rules known for this species, strictest first. */
  | { readonly kind: 'rules'; readonly checks: readonly SizeCheck[] }
  /** Another species or another coast. "We do not know" is not "there is none". */
  | { readonly kind: 'unknown' }
  | { readonly kind: 'none' };

/** The rule that asks to report this fish, when it applies to a catch that was kept. */
export function declareRule(
  entry: Pick<CatchEntry, 'outcome' | 'species' | 'released' | 'mode' | 'point'>,
  caughtAt: UtcMs,
  rulesFor: (id: SpeciesId) => readonly Regulation[],
): DeclareRule | null {
  if (entry.outcome === 'blank' || !entry.species || entry.released) return null;
  if (entry.point && !inBounds(entry.point, GALICIA_BOUNDS)) return null;
  const rule = rulesFor(entry.species).find(
    (r): r is DeclareRule =>
      r.rule.kind === 'declareCatch' &&
      (r.mode === 'both' || r.mode === entry.mode) &&
      regulationStatus(r, caughtAt) !== 'upcoming',
  );
  return rule ?? null;
}

const isSizeRule = (r: Regulation): r is SizeRule => r.rule.kind === 'minimumSize';

export function sizeAdvice(
  entry: Pick<
    CatchEntry,
    'outcome' | 'species' | 'otherSpecies' | 'lengthCm' | 'weightKg' | 'mode' | 'point'
  >,
  caughtAt: UtcMs,
  rulesFor: (id: SpeciesId) => readonly Regulation[],
): SizeAdvice {
  if (entry.outcome === 'blank') return { kind: 'none' };
  if (!entry.species) return { kind: entry.otherSpecies ? 'unknown' : 'none' };
  if (entry.point && !inBounds(entry.point, GALICIA_BOUNDS)) return { kind: 'unknown' };
  const checks = rulesFor(entry.species)
    .filter(isSizeRule)
    .filter((r) => r.mode === 'both' || r.mode === entry.mode)
    .flatMap((rule): SizeCheck[] => {
      const status = regulationStatus(rule, caughtAt);
      if (status === 'upcoming') return [];
      const measured = rule.rule.unit === 'kg' ? entry.weightKg : entry.lengthCm;
      return [
        {
          rule,
          unconfirmed: status === 'unconfirmed',
          under: measured === null ? null : measured < rule.rule.value,
        },
      ];
    })
    .sort((a, b) => b.rule.rule.value - a.rule.rule.value);
  return checks.length > 0 ? { kind: 'rules', checks } : { kind: 'unknown' };
}
