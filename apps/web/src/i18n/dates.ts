import { INTL_LOCALE, type Locale } from '@marea/shared';

/**
 * Chrome ships no Galician `Intl` data and falls back to the language of the device, so gl would show "Mon 28".
 * Galician dates are therefore Spanish ones (same order and punctuation) with these names in place.
 */
const NAMES = {
  weekday: {
    dom: ['domingo', 'dom'], lun: ['luns', 'luns'], mar: ['martes', 'mar'], mié: ['mércores', 'mér'],
    jue: ['xoves', 'xov'], vie: ['venres', 'ven'], sáb: ['sábado', 'sáb'],
  },
  month: {
    ene: ['xaneiro', 'xan'], feb: ['febreiro', 'feb'], mar: ['marzo', 'mar'], abr: ['abril', 'abr'],
    may: ['maio', 'maio'], jun: ['xuño', 'xuño'], jul: ['xullo', 'xul'], ago: ['agosto', 'ago'],
    sep: ['setembro', 'set'], oct: ['outubro', 'out'], nov: ['novembro', 'nov'], dic: ['decembro', 'dec'],
  },
} as const; // prettier-ignore

export interface DateFormat {
  format: (t: number) => string;
  formatToParts: (t: number) => Intl.DateTimeFormatPart[];
}
/** Every date of the interface is made here, never with `Intl.DateTimeFormat` directly. */
export function dateFormat(locale: Locale, options: Intl.DateTimeFormatOptions): DateFormat {
  const f = new Intl.DateTimeFormat(INTL_LOCALE[locale], options);
  if (locale !== 'gl') return { format: (t) => f.format(t), formatToParts: (t) => f.formatToParts(t) };
  const formatToParts = (t: number) =>
    f.formatToParts(t).map((p) => {
      if ((p.type !== 'weekday' && p.type !== 'month') || /\d/.test(p.value)) return p;
      const names: Readonly<Record<string, readonly [long: string, short: string]>> = NAMES[p.type];
      const name = names[p.value.slice(0, 3).toLowerCase()];
      return name ? { type: p.type, value: name[options[p.type] === 'long' ? 0 : 1] } : p;
    });
  return {
    formatToParts,
    format: (t) =>
      formatToParts(t)
        .map((p) => p.value)
        .join(''),
  };
}
