import { type MessageKey } from '@marea/shared';

const SIXTEEN = [
  'n', 'nne', 'ne', 'ene', 'e', 'ese', 'se', 'sse', 's', 'ssw', 'sw', 'wsw', 'w', 'wnw', 'nw', 'nnw',
] as const; // prettier-ignore
/** Which of the points a bearing falls on. Any number of degrees, also negative. */
const point = (degrees: number, step: 1 | 2): string => {
  const sector = 22.5 * step;
  return SIXTEEN[(((Math.round(degrees / sector) * step) % 16) + 16) % 16]!;
};
/** Text key of a bearing: `short` is "NNO" (16 points), `long` is "noroeste" (8 points), for sentences. */
export const compassKey = (degrees: number, form: 'short' | 'long' = 'short'): MessageKey =>
  form === 'short' ? `compass.short.${point(degrees, 1)}` : `compass.long.${point(degrees, 2)}`;
