import {
  type BlockReason,
  type Confidence,
  type Explanation,
  type FactorId,
  type FactorResult,
  type MessageKey,
  type SafetyLevel,
} from '@marea/shared';
import { type I18n } from '../contracts.ts';

/** "La marea subiendo y el oleaje de 1,2 m favorecen a la lubina, pero es pleno día." */
export function explanationText(i18n: I18n, e: Explanation): string {
  const list = (all: Explanation['pros']) => i18n.list(all.map((m) => i18n.ref(m)));
  const params = { pros: list(e.pros), cons: list(e.cons), species: i18n.t(`species.${e.species}.object`) };
  const text =
    e.template === 'average' || e.template === 'vetoed'
      ? i18n.t(`explain.sentence.${e.template}`, params)
      : i18n.plural(
          `explain.sentence.${e.template}`,
          e.template === 'cons' ? e.cons.length : e.pros.length,
          params,
        );
  return text.charAt(0).toLocaleUpperCase(i18n.locale) + text.slice(1);
}

/** Keys of the texts that go beside a number, so that no screen has to know how they are named. */
export const factorKey = (id: FactorId): MessageKey => `factor.${id}.name`;
export const effectKey = (f: Pick<FactorResult, 'effect' | 'limiting'>): MessageKey =>
  `factor.effect.${f.limiting ? 'limiting' : f.effect}`;
export const bandKey = (band: Confidence['band']): MessageKey => `confidence.band.${band}`;
export const levelKey = (level: SafetyLevel): MessageKey => `safety.level.${level}`;
export const blockKey = (reason: BlockReason): MessageKey => `safety.blocked.${reason}`;
/** Goes wherever a limit is shown. */
export const LIMIT_NOTE: MessageKey = 'safety.limitNote';
/** Goes beside the level when `warningsChecked` is false. */
export const WARNINGS_UNCHECKED: MessageKey = 'safety.warningsUnchecked';
