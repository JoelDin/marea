import { type CatchEntry, type MessageKey, type MethodId, type SpeciesId } from '@marea/shared';
import { type I18n } from '../contracts.ts';

/** A text that belongs to another part of the app; the name itself while that part has not arrived. */
const orId = (t: I18n['t'], key: MessageKey, id: string): string => {
  const text = t(key);
  return text === key ? id.charAt(0).toUpperCase() + id.slice(1) : text;
};
export const speciesName = (t: I18n['t'], id: SpeciesId): string => orId(t, `species.${id}.name`, id);
export const methodName = (t: I18n['t'], id: MethodId): string => orId(t, `species.method.${id}`, id);

/** "Lubina", the name the user wrote, or "Sin especie". */
export const catchName = (t: I18n['t'], e: Pick<CatchEntry, 'species' | 'otherSpecies'>): string =>
  e.species ? speciesName(t, e.species) : (e.otherSpecies ?? t('log.species.none'));
