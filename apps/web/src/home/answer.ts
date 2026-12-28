/** What the plate says, worked out apart from how it is drawn. Danger goes first, then what nobody could check. */
import {
  type Confidence,
  type FishingMode,
  type FishingWindow,
  type Freshness,
  type SafetyLevel,
  type SafetyReason,
  type Spot,
  type UtcMs,
  toCivilDate,
} from '@marea/shared';
import { tideAt } from '@marea/tides';
import { spotName } from '../app/spotName.ts';
import { type I18n } from '../contracts.ts';
import { type Format } from '../i18n/index.ts';
import { blockKey } from '../score/text.ts';
import { type PointForecast } from '../contracts.ts';
import { type Home, safetyNow } from './load.ts';

export type PlateView =
  | {
      readonly tone: 'danger';
      readonly safety: string;
      readonly headline: string;
      readonly cause: string;
      /** An official warning beside another cause. The line under the plate says it better, with its end. */
      readonly official?: string;
      readonly after?: string;
      readonly spoken: string;
    }
  | {
      readonly tone: 'plain';
      readonly level: SafetyLevel;
      readonly safety: string;
      readonly when: string;
      readonly label?: string;
      readonly place?: string;
      readonly band?: Confidence['band'];
      /** The proposed hours call for care. */
      readonly careful?: boolean;
      readonly line?: string;
      readonly spoken: string;
    };
export interface Question {
  readonly now: UtcMs;
  readonly mode: FishingMode;
  readonly any: boolean;
  readonly maxDistanceKm: number | null;
}

export const lower = (s: string) => s.charAt(0).toLocaleLowerCase() + s.slice(1);
const sentence = (parts: readonly (string | undefined)[]) =>
  parts
    .filter((p) => p)
    .map((p) => p!.replace(/\.$/, ''))
    .join('. ') + '.';

/** "Olas de 3,1 m. Nuestro límite, no oficial, es 2,5 m." or the sentence of the engine. */
export function causeText(r: SafetyReason, i18n: I18n): string {
  if (r.cause !== 'waveHeight' || !r.decidedBy) return `${i18n.ref(r.message)}.`;
  const { value, limit } = r.decidedBy;
  return i18n.t('home.cause.now', {
    height: { kind: 'height', value },
    limit: { kind: 'height', value: limit },
  });
}
/**
 * The same for the middle of a sentence. The figure behind a caution is where care begins, not our limit: beside
 * a recommended hour, "olas de 2,4 m (límite: 1,5 m)" would say that it is over it.
 */
export const shortCause = (r: SafetyReason, i18n: I18n): string => {
  const text = lower(i18n.ref(r.message));
  return r.level === 'caution' ? text.replace(/ \([^()]*\)$/, '') : text;
};

export function tideWord(place: PointForecast | null, t: UtcMs, i18n: I18n): string | undefined {
  const phase = place?.tides && tideAt(place.tides, t)?.phase;
  if (!phase) return undefined;
  return i18n.t(phase === 'rising' || phase === 'falling' ? `home.tide.${phase}` : 'home.tide.slack');
}

/** Hours of a window, with "≈" when they are doubtful. */
export const windowText = (w: FishingWindow, f: Format): string =>
  (w.confidence.band === 'low' ? '≈' : '') + f.window(w.start, w.end);

function safetyLine(home: Home, i18n: I18n, f: Format) {
  const { t } = i18n;
  const s = safetyNow(home);
  if (!s) return { level: 'unknown', text: t('home.safety.unknown') } as const;
  const first = s.reasons[0];
  const text = (): string => {
    switch (s.level) {
      case 'ok': {
        const h = home.forecast!.hours[0]!.shown.waveHeightM;
        return h === null ? t('home.safety.unknown') : t('home.safety.ok', { height: f.height(h) });
      }
      case 'caution': {
        const { waveHeightM: h, wavePeriodS: p } = home.forecast!.hours[0]!.shown;
        if (first?.cause.startsWith('wave') && h !== null && p !== null)
          return t('home.safety.waves', { height: f.height(h), period: f.number(p) });
        return t('home.safety.caution', { cause: first ? shortCause(first, i18n) : '' });
      }
      case 'unknown':
        return first
          ? t('home.safety.missing', { cause: shortCause(first, i18n) })
          : t('home.safety.unknown');
      case 'danger':
        return first ? t('home.safety.here', { cause: shortCause(first, i18n) }) : t('home.safety.danger');
    }
  };
  // Not being able to read the warnings is said beside the level, or it would pass for "there are none".
  return {
    level: s.level,
    text: s.warningsChecked ? text() : t('home.safety.warnings', { text: text() }),
  } as const;
}

/** null while the answer has none, which only a ranking of one hour does. */
export function plateOf(
  home: Home,
  freshness: Freshness,
  q: Question,
  i18n: I18n,
  f: Format,
): PlateView | null {
  const { answer } = home.ranking;
  if (!answer) return null;
  const { t } = i18n;
  const { now, mode } = q;
  const safety = safetyNow(home);
  const inDanger = safety?.level === 'danger';
  const official = safety?.reasons.find((r) => r.cause === 'officialWarning' && r.level === 'danger');
  const tideNow = tideWord(home.forecast, now, i18n);
  const ahead = tideNow && t('home.tide.now', { tide: tideNow });
  const line = safetyLine(home, i18n, f);

  // An expired forecast proves nothing about the sea, but an official warning still counts.
  if (freshness.level === 'expired' && !official) {
    const when = t('home.expired.title');
    const body = t('home.expired.body', { age: f.age(freshness.ageMs) });
    return {
      tone: 'plain', level: 'unknown', safety: t('home.safety.unknown'), when, line: body,
      spoken: sentence([t('home.safety.unknown'), when, body, ahead]),
    }; // prettier-ignore
  }

  const place = (s: Spot) => spotName(s, i18n);
  const danger = (
    span: 'now' | 'today' | 'week',
    cause: string,
    after?: string,
    warning?: string,
  ): PlateView => {
    const headline = t(`home.danger.${span}.${mode}`);
    const state = [t('home.safety.danger'), tideNow].filter(Boolean).join(' · ');
    return {
      tone: 'danger',
      safety: safety && !safety.warningsChecked ? t('home.safety.warnings', { text: state }) : state,
      headline,
      cause,
      ...(warning ? { official: warning } : {}),
      ...(after ? { after } : {}),
      spoken: sentence([headline, cause, warning, after, ahead]),
    };
  };
  const warningText = official && causeText(official, i18n);
  const causesNow = () => {
    const first = safety?.reasons.find((r) => r.level === 'danger');
    return first && first !== official ? causeText(first, i18n) : '';
  };
  /** Nothing today: neither here nor in the windows of the listed spots. */
  const nothingToday = () => {
    const today = toCivilDate(now);
    const here = home.forecast?.hours.some(
      (h) => toCivilDate(h.t) === today && h.verdicts.some((v) => v.recommendation.allowed),
    );
    const listed = home.ranking.ranked.some(
      ({ search }) => search.kind === 'windows' && search.windows.some((w) => toCivilDate(w.start) === today),
    );
    const proposed = answer.kind === 'go' && toCivilDate(answer.window.start) === today;
    return !here && !listed && !proposed;
  };

  switch (answer.kind) {
    case 'go': {
      const { window: w, isNow, spot } = answer;
      const low = w.confidence.band === 'low';
      const hours = windowText(w, f);
      const days = f.daysBetween(now, w.start);
      const careful = w.safety.level === 'caution';
      const day = f.day(w.start);
      // Only when it is dangerous everywhere: a list with zones must not hang under "no recomendamos".
      if (inDanger && !home.someNow) {
        const where = place(spot);
        const after =
          days === 0
            ? t('home.after.today', { hours, place: where })
            : t(low ? 'home.after.maybe' : 'home.after.day', { day, hours, place: where });
        return danger(
          nothingToday() ? 'today' : 'now',
          causesNow(),
          careful ? `${after}, ${t('home.careful')}` : after,
          warningText,
        );
      }
      const when = isNow ? 'now' : days === 0 ? 'today' : days === 1 ? 'tomorrow' : 'day';
      const label = (d: string) => t(`home.${low ? 'maybe' : 'best'}.${when}`, { day: d });
      const species = i18n.t(`species.${w.species}.name`);
      const tide = tideWord(home.proposed ?? home.forecast, isNow ? now : w.peak, i18n);
      const tideText = tide && t(isNow ? 'home.tide.now' : 'home.tide.then', { tide });
      return {
        tone: 'plain',
        level: line.level,
        safety: line.text,
        when: isNow ? t('home.now', { hour: Number(f.clock(w.end).slice(0, 2)) || 24 }) : hours,
        label: label(f.dayShort(w.start)) + (q.any ? ` · ${species}` : ''),
        place: place(spot),
        band: w.confidence.band,
        ...(careful ? { careful } : {}),
        ...(tideText ? { line: tideText } : {}),
        spoken: sentence([
          line.text,
          t('home.spoken', { when: label(day), hours: f.windowInWords(w.start, w.end), place: place(spot) }) +
            (q.any ? ` ${species}` : ''),
          t(`ui.confidence.${w.confidence.band}`),
          careful ? t('home.careful') : undefined,
          tideText,
        ]),
      };
    }
    case 'flat': {
      if (inDanger && !home.someNow)
        return danger(nothingToday() ? 'today' : 'now', causesNow(), undefined, warningText);
      const span = nothingToday() ? 'week' : 'today';
      const when = t(`home.flat.${span}`);
      const label = t(`home.flat.${span}Note`);
      const v = home.ranking.ranked.find((r) => r.spot.id === answer.spot.id);
      return {
        tone: 'plain', level: line.level, safety: line.text, when, label, place: place(answer.spot),
        ...(v ? { band: v.result.confidence.band } : {}), ...(ahead ? { line: ahead } : {}),
        spoken: sentence([line.text, when, label, place(answer.spot), ahead]),
      }; // prettier-ignore
    }
    case 'noSafeWindow': {
      const { outlook: o } = answer;
      if (o.hours.danger === 0) {
        const when = t('home.noZone');
        return {
          tone: 'plain', level: 'unknown', safety: line.level === 'unknown' ? line.text : t('home.safety.unknown'),
          when, ...(ahead ? { line: ahead } : {}), spoken: sentence([line.text, when, ahead]),
        }; // prettier-ignore
      }
      const waves = o.mainCause === 'waveHeight' && o.worst && o.worst.waveHeightM > o.waveLimitM;
      const main = home.forecast?.hours
        .flatMap((h) => h.verdicts[0]?.recommendation.safety.reasons ?? [])
        // A caution closes no week, so it is never its reason.
        .find((r) => r.cause === o.mainCause && r.level !== 'caution');
      const own = waves
        ? t('home.cause.week', { height: f.height(o.worst.waveHeightM), limit: f.height(o.waveLimitM) })
        : main
          ? causeText(main, i18n)
          : '';
      return danger(
        'week',
        o.mainCause === 'officialWarning' && warningText ? '' : own,
        undefined,
        warningText,
      );
    }
    case 'nothingSuitable': {
      const why = t(blockKey(answer.blocked[0] ?? 'lowConfidence'));
      if (inDanger) return danger(nothingToday() ? 'today' : 'now', causesNow(), undefined, warningText);
      const when = t('home.none');
      return {
        tone: 'plain', level: line.level, safety: line.text, when, line: why,
        spoken: sentence([line.text, when, why, ahead]),
      }; // prettier-ignore
    }
    case 'noSpots': {
      const when = q.maxDistanceKm === null ? t('home.noSpots.title') : t('home.noSpots.within', { km: f.distance(q.maxDistanceKm) }); // prettier-ignore
      const body = t('home.noSpots.body');
      return {
        tone: 'plain', level: 'unknown', safety: t('home.safety.unknown'), when, line: body,
        spoken: sentence([when, body]),
      }; // prettier-ignore
    }
  }
}
