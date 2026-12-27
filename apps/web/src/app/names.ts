import { type FishingMode, type MethodId, type SpeciesChoice } from '@marea/shared';
import { type I18n } from '../contracts.ts';

export const speciesName = ({ t }: Pick<I18n, 't'>, id: SpeciesChoice): string =>
  id === 'any' ? t('app.species.any') : t(`species.${id}.name`);
export const methodName = ({ t }: Pick<I18n, 't'>, id: MethodId): string => t(`species.method.${id}`);
export const modeName = ({ t }: Pick<I18n, 't'>, mode: FishingMode): string => t(`app.mode.${mode}`);
