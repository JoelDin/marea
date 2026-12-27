import { type HourVerdict, type ScoringApi } from '@marea/shared';

const complete = (v: HourVerdict): number =>
  v.result.kind === 'scored' && v.result.unknownLimits.length === 0 ? 1 : 0;

export const orderSpecies: ScoringApi['orderSpecies'] = (verdicts) =>
  [...verdicts].sort(
    (a, b) =>
      Number(b.recommendation.allowed) - Number(a.recommendation.allowed) ||
      complete(b) - complete(a) ||
      b.result.score - a.result.score,
  );
