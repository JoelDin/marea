import { scoringConfig } from '@marea/config';
import { BLOCK_REASONS, type BlockReason, HORIZON_HOURS, type SafetyApi } from '@marea/shared';

/** The single gate. A new reason to block goes here and nowhere else. */
export const recommend: SafetyApi['recommend'] = (input) => {
  const { mode, safety, season, result } = input;
  const blocks: Record<BlockReason, boolean> = {
    danger: safety.level === 'danger',
    safetyUnknown: safety.level === 'unknown',
    past: input.horizonHours < 0,
    forecastExpired: input.forecastExpired,
    beyondHorizon: input.horizonHours >= HORIZON_HOURS,
    vetoed: result.kind === 'vetoed',
    closedSeason: season.state === 'closed',
    maybeClosedSeason: season.state === 'maybeClosed',
    nightFromBoat: mode === 'boat' && !input.sunUp,
    outOfReach: result.kind === 'scored' && result.outOfReach,
    missingKeyInput: result.kind === 'scored' && result.unknownLimits.length > 0,
    lowConfidence:
      result.kind === 'scored' && result.confidence.value < scoringConfig().confidence.minimumToRecommend,
  };
  const blocked = BLOCK_REASONS.filter((r) => blocks[r]);
  return { allowed: blocked.length === 0, blocked, safety, season };
};
