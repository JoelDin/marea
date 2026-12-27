import { zMessageKey } from './schemas.ts';
import { zSpeciesId } from './species.ts';
import { APP_TIME_ZONE, HOUR, toCivil } from './time.ts';
import { type UtcMs } from './units.ts';
import { z, zCivilDate, zHttpsUrl, zMonthDay, zUtcMs } from './zod.ts';

/** `sea` covers a rule the app shows everywhere because the inner/outer waters line is not mapped. */
export const zRegulation = z
  .object({
    id: z.string().check(z.regex(/^[a-z0-9-]+$/)),
    /** null = applies to every species. */
    speciesId: z.nullable(zSpeciesId),
    jurisdiction: z.enum(['galicia', 'spain', 'eu']),
    waters: z.enum(['inner', 'outer', 'all']),
    mode: z.enum(['shore', 'boat', 'both']),
    rule: z.discriminatedUnion('kind', [
      z.object({ kind: z.literal('minimumSize'), value: z.number(), unit: z.enum(['cm', 'cmMantle', 'kg']) }),
      z.object({
        kind: z.literal('dailyLimit'),
        value: z.number(),
        unit: z.enum(['pieces', 'kg']),
        per: z.enum(['person', 'boat']),
      }),
      /** Repeats every year between the two dates, both included, while the regulation is valid. */
      z.object({ kind: z.literal('closedSeason'), from: zMonthDay, to: zMonthDay }),
      /** Only between sunrise and sunset. */
      z.object({ kind: z.literal('daylightOnly') }),
      z.object({ kind: z.literal('declareCatch'), withinHours: z.number() }),
      z.object({ kind: z.literal('licence') }),
      z.object({ kind: z.literal('text') }),
    ]),
    /** One sentence for the interface, in the `legal` namespace. */
    messageKey: zMessageKey,
    sourceUrl: zHttpsUrl,
    sourceName: z.string(),
    dateChecked: zCivilDate,
    validFrom: zUtcMs,
    /** Last instant it applies; null when the text has no end date. */
    validTo: z.nullable(zUtcMs),
    /** A fact we could not confirm, shown with the rule. */
    caution: z.optional(zMessageKey),
  })
  .check(z.refine((r) => r.validTo === null || r.validTo > r.validFrom, 'validTo must be after validFrom'));
export type Regulation = z.infer<typeof zRegulation>;
export const zRegulationsConfig = z.object({ version: z.int(), regulations: z.array(zRegulation) });
export type RegulationsConfig = z.infer<typeof zRegulationsConfig>;

/** unconfirmed = the text we read has ended; show it as a precaution with the official link. */
export type RegulationStatus = 'upcoming' | 'inForce' | 'unconfirmed';
export const regulationStatus = (r: Pick<Regulation, 'validFrom' | 'validTo'>, t: UtcMs): RegulationStatus =>
  t < r.validFrom ? 'upcoming' : r.validTo !== null && t > r.validTo ? 'unconfirmed' : 'inForce';

export type SeasonState =
  | { readonly state: 'open' }
  /** `closed`: a rule in force says so. `maybeClosed`: only an ended rule says so. Neither is recommended. */
  | { readonly state: 'closed' | 'maybeClosed'; readonly regulation: Regulation };

const monthDay = (t: UtcMs): string => {
  const c = toCivil(t, APP_TIME_ZONE);
  return `${String(c.month).padStart(2, '0')}-${String(c.day).padStart(2, '0')}`;
};
/** Ranges may cross the new year ("11-15" to "02-10"). */
export const inYearlyRange = (t: UtcMs, from: string, to: string): boolean => {
  const d = monthDay(t);
  return from <= to ? d >= from && d <= to : d >= from || d <= to;
};

export function seasonState(rules: readonly Regulation[], speciesId: string, t: UtcMs): SeasonState {
  let maybe: Regulation | undefined;
  for (const r of rules) {
    if (r.rule.kind !== 'closedSeason' || (r.speciesId !== null && r.speciesId !== speciesId)) continue;
    if (!inYearlyRange(t, r.rule.from, r.rule.to)) continue;
    const status = regulationStatus(r, t);
    if (status === 'inForce') return { state: 'closed', regulation: r };
    if (status === 'unconfirmed') maybe ??= r;
  }
  return maybe ? { state: 'maybeClosed', regulation: maybe } : { state: 'open' };
}
/** Warn this long before a rule in use ends. */
export const RULE_EXPIRY_NOTICE_MS = 14 * 24 * HOUR;
