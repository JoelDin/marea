import {
  APP_TIME_ZONE,
  DAY,
  HOUR,
  INTL_LOCALE,
  type Locale,
  MINUTE,
  type Quantity,
  type Settings,
  type UtcMs,
  metresPerSecond,
  msToKmh,
  msToKnots,
  toCivilDate,
  utcMs,
} from '@marea/shared';
import { dateFormat } from './dates.ts';

/** Thin no-break space between a number and its unit. */
const THIN = '\u202f';
/** Ordinary no-break space, for "2 h 29 min". */
const NBSP = '\u00a0';

export type WindUnit = Settings['windUnit'];
const WIND_LABEL: Record<WindUnit, Record<Locale, string>> = {
  kmh: { es: 'km/h', gl: 'km/h', en: 'km/h' },
  knots: { es: 'nudos', gl: 'nós', en: 'kn' },
  ms: { es: 'm/s', gl: 'm/s', en: 'm/s' },
};
const AND: Record<Locale, readonly [from: string, to: string]> = {
  es: ['de', 'a'],
  gl: ['de', 'a'],
  en: ['from', 'to'],
};

/**
 * Every number, date and unit of the interface. Times are always those of Europe/Madrid, whatever the device
 * says. Units of the input are fixed: degrees Celsius, metres, metres per second, kilometres, milliseconds.
 */
export interface Format {
  number: (v: number, decimals?: number) => string;
  /** "14,5 °C" */
  temperature: (celsius: number) => string;
  /** Waves and tide: "1,4 m" */
  height: (metres: number) => string;
  /** Whole metres: "23 m" */
  depth: (metres: number) => string;
  /** Wind and gusts in the unit of the settings: "18 km/h" */
  speed: (ms: number) => string;
  /** Currents, always in m/s: "0,3 m/s" */
  current: (ms: number) => string;
  /** "0,4 km", "17 km" */
  distance: (km: number) => string;
  /** 0 to 100: "81 %" */
  percent: (v: number) => string;
  /** "18:59" */
  clock: (t: UtcMs) => string;
  /** "16–18 h"; `bare` leaves the unit out, for the day tabs. */
  window: (start: UtcMs, end: UtcMs, bare?: boolean) => string;
  /** "de 16 a 18 h", to use inside a sentence. */
  windowInWords: (start: UtcMs, end: UtcMs) => string;
  /** "2 h 29 min", "40 min", "3 días" is `age`. */
  duration: (ms: number) => string;
  /** One rounded unit, for ages: "40 min", "9 h", "3 días". Under a minute it says "1 min". */
  age: (ms: number) => string;
  /** "dom 27" */
  dayShort: (t: UtcMs) => string;
  /** "domingo 27" */
  day: (t: UtcMs) => string;
  /** "27 dic 2026" */
  date: (t: UtcMs) => string;
  /** "domingo, 27 de diciembre de 2026" */
  dateLong: (t: UtcMs) => string;
  /** "27/12/2026, 16:30", for lists of records. */
  dateTime: (t: UtcMs) => string;
  /** Whole civil days between two instants: 0 today, 1 tomorrow. Right on days of 23 and 25 hours. */
  daysBetween: (from: UtcMs, to: UtcMs) => number;
  /** "12 MB" */
  bytes: (n: number) => string;
  quantity: (q: Quantity) => string;
}

const cache = new Map<string, Format>();
export function formatFor(locale: Locale, windUnit: WindUnit = 'kmh'): Format {
  const id = `${locale} ${windUnit}`;
  let f = cache.get(id);
  if (!f) cache.set(id, (f = build(locale, windUnit)));
  return f;
}

function build(locale: Locale, windUnit: WindUnit): Format {
  const tag = INTL_LOCALE[locale];
  const numbers = new Map<number, Intl.NumberFormat>();
  const number = (v: number, decimals = 0): string => {
    let f = numbers.get(decimals);
    if (!f) {
      f = new Intl.NumberFormat(tag, { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
      numbers.set(decimals, f);
    }
    // -0 would print as "-0".
    const rounded = Number(v.toFixed(decimals));
    return f.format(rounded === 0 ? 0 : rounded);
  };
  const dates = (options: Intl.DateTimeFormatOptions) => {
    const f = dateFormat(locale, { ...options, timeZone: APP_TIME_ZONE });
    return (t: UtcMs): string => f.format(t);
  };
  const parts = (options: Intl.DateTimeFormatOptions, order: readonly Intl.DateTimeFormatPartTypes[]) => {
    const f = dateFormat(locale, { ...options, timeZone: APP_TIME_ZONE });
    return (t: UtcMs): string => {
      const p = f.formatToParts(t);
      // Some languages write "dom." and "dic.": the point says nothing on a label this short.
      return order.map((type) => p.find((x) => x.type === type)?.value.replace(/\.$/, '') ?? '').join(' ');
    };
  };
  const plainClock = dates({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
  const second = { es: '2.ª', gl: '2.ª', en: '2nd' }[locale];
  /** The last Sunday of October has two o'clock twice. */
  const clock = (t: UtcMs): string => {
    const shown = plainClock(t);
    const d = new Date(t);
    const mayRepeat = d.getUTCMonth() === 9 && d.getUTCDate() > 24 && d.getUTCHours() === 1;
    return mayRepeat && plainClock(utcMs(t - HOUR)) === shown ? `${shown} (${second})` : shown;
  };
  const hourOf = (t: UtcMs) => Number(clock(t).slice(0, 2));
  /** An end at midnight is "24": "22–24 h" is clearer than "22–0 h". */
  const endHour = (t: UtcMs) => hourOf(t) || 24;
  const days = (n: number): string => {
    const one = new Intl.PluralRules(tag).select(n) === 'one';
    const word = { es: one ? 'día' : 'días', gl: one ? 'día' : 'días', en: one ? 'day' : 'days' }[locale];
    return `${number(n)}${NBSP}${word}`;
  };
  const unit = (v: string, u: string) => `${v}${THIN}${u}`;
  const speed = (ms: number): string => {
    const v = metresPerSecond(ms);
    const shown = windUnit === 'kmh' ? msToKmh(v) : windUnit === 'knots' ? msToKnots(v) : v;
    return unit(number(shown), WIND_LABEL[windUnit][locale]);
  };
  const format: Format = {
    number,
    speed,
    clock,
    temperature: (c) => unit(number(c, 1), '°C'),
    height: (m) => unit(number(m, 1), 'm'),
    depth: (m) => unit(number(m), 'm'),
    current: (ms) => unit(number(ms, 1), 'm/s'),
    distance: (km) => unit(number(km, km < 9.95 && Math.abs(km - Math.round(km)) >= 0.05 ? 1 : 0), 'km'),
    percent: (v) => (locale === 'en' ? `${number(v)}%` : unit(number(v), '%')),
    window: (a, b, bare) => {
      const range = `${hourOf(a)}–${endHour(b)}`;
      return bare ? range : unit(range, 'h');
    },
    windowInWords: (a, b) => {
      const [from, to] = AND[locale];
      return `${from} ${hourOf(a)} ${to} ${unit(String(endHour(b)), 'h')}`;
    },
    duration: (ms) => {
      const minutes = Math.max(0, Math.round(ms / MINUTE));
      // Texts of other parts pass ages as durations: "74 h 12 min" helps nobody.
      if (minutes >= 48 * 60) return days(Math.round(ms / DAY));
      const h = Math.floor(minutes / 60);
      const min = minutes % 60;
      if (h === 0) return `${min}${NBSP}min`;
      return min === 0 ? `${number(h)}${NBSP}h` : `${number(h)}${NBSP}h${NBSP}${min}${NBSP}min`;
    },
    age: (ms) => {
      if (ms < HOUR - MINUTE / 2) return `${Math.max(1, Math.round(ms / MINUTE))}${NBSP}min`;
      if (ms < 2 * DAY - HOUR / 2) return `${Math.round(ms / HOUR)}${NBSP}h`;
      return days(Math.round(ms / DAY));
    },
    dayShort: parts({ weekday: 'short', day: 'numeric' }, ['weekday', 'day']),
    day: parts({ weekday: 'long', day: 'numeric' }, ['weekday', 'day']),
    date: parts({ day: 'numeric', month: 'short', year: 'numeric' }, ['day', 'month', 'year']),
    dateLong: dates({ weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
    dateTime: dates({
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }),
    daysBetween: (from, to) =>
      Math.round((Date.parse(toCivilDate(to)) - Date.parse(toCivilDate(from))) / DAY),
    bytes: (n) =>
      n < 1e6 ? unit(number(Math.ceil(n / 1e3)), 'kB') : unit(number(n / 1e6, n < 1e7 ? 1 : 0), 'MB'),
    quantity: (q) => {
      switch (q.kind) {
        case 'temperature':
          return format.temperature(q.value);
        case 'height':
          return format.height(q.value);
        case 'depth':
          return format.depth(q.value);
        case 'speed':
          return speed(q.value);
        case 'distance':
          return format.distance(q.value);
        case 'percent':
          return format.percent(q.value);
        case 'time':
          return clock(utcMs(q.value));
        case 'duration':
          return format.duration(q.value);
        case 'number':
          return number(q.value, Number.isInteger(q.value) ? 0 : 1);
      }
    },
  };
  return format;
}
