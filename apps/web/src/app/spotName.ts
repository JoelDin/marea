import { type MessageRef, type Spot, type UtcMs, msg } from '@marea/shared';
import { type I18n } from '../contracts.ts';
import { compassKey } from '../i18n/index.ts';

/** Name of a spot for people: its place, or "Bajo a 2,1 km al NO de Cabo Ortegal". Never an invented name. */
export function spotName({ label }: Pick<Spot, 'label'>, i18n: Pick<I18n, 't'>): string {
  if (label.kind === 'place') return label.name;
  return i18n.t(`app.spot.${label.feature}`, {
    distance: { kind: 'distance', value: label.distanceKm },
    bearing: msg(compassKey(label.bearing)),
    name: label.nearName,
  });
}
/** What is known about getting there. Always shown with the spot: no access has been checked. */
/** Beaches have bathers from June to September. The rest of the year the note would only hide the others. */
const bathing = (t: UtcMs) => [5, 6, 7, 8].includes(new Date(t).getUTCMonth());
export const accessNotes = ({ access }: Pick<Spot, 'access'>, t: UtcMs): readonly MessageRef[] =>
  access.filter((a) => a !== 'beachBathers' || bathing(t)).map((a) => msg(`app.access.${a}`));
