/** The entry form as plain values, and the way from them to a catch. No interface here, so it can be tested. */
import {
  type CatchEntry,
  type ConditionsSnapshot,
  type FishingMode,
  type LatLon,
  type MessageKey,
  type MethodId,
  type SpeciesId,
  type UtcMs,
  civilToUtc,
  floorHour,
  toCivil,
  EARLIEST_CATCH,
} from '@marea/shared';

export interface FormPhoto {
  readonly id: string;
  /** null = already stored. */
  readonly blob: Blob | null;
}
export interface FormValues {
  readonly outcome: CatchEntry['outcome'];
  readonly species: SpeciesId | 'other' | null;
  readonly otherSpecies: string;
  readonly length: string;
  readonly weight: string;
  readonly released: boolean;
  readonly mode: FishingMode;
  readonly method: MethodId | null;
  readonly point: LatLon | null;
  readonly placeName: string;
  /** Civil time of the coast, "2026-12-27T16:30", as the browser field writes it. */
  readonly when: string;
  readonly notes: string;
  readonly photos: readonly FormPhoto[];
}
export interface Draft {
  readonly point: LatLon | null;
  readonly placeName: string | null;
  readonly conditions: ConditionsSnapshot | null;
  readonly outcome?: CatchEntry['outcome'];
}

const pad = (n: number) => String(n).padStart(2, '0');
export function toField(t: UtcMs): string {
  const c = toCivil(t);
  return `${c.year}-${pad(c.month)}-${pad(c.day)}T${pad(c.hour)}:${pad(c.minute)}`;
}
/**
 * Always Europe/Madrid, whatever the phone says. The hour skipped in spring does not exist; of the one that is
 * repeated in autumn, the first is taken unless it was already the second.
 */
export function fromField(text: string, before?: UtcMs): UtcMs | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(text);
  if (!m) return null;
  const [year, month, day, hour, minute] = m.slice(1).map(Number) as [number, number, number, number, number];
  try {
    const all = civilToUtc({ year, month, day, hour, minute });
    const minuteOf = (t: number) => Math.floor(t / 60_000);
    return all.find((t) => before !== undefined && minuteOf(t) === minuteOf(before)) ?? all[0] ?? null;
  } catch {
    return null;
  }
}
/** "42,5" and "42.5" are the same. Empty is null; anything else that is not a number is NaN. */
export const toNumber = (text: string): number | null =>
  text.trim() === ''
    ? null
    : /^\d+(?:[.,]\d*)?$/.test(text.trim())
      ? Number(text.trim().replace(',', '.'))
      : NaN;

export const fromEntry = (e: CatchEntry, decimal: (v: number) => string): FormValues => ({
  outcome: e.outcome,
  species: e.species ?? (e.otherSpecies ? 'other' : null),
  otherSpecies: e.otherSpecies ?? '',
  length: e.lengthCm === null ? '' : decimal(e.lengthCm),
  weight: e.weightKg === null ? '' : decimal(e.weightKg),
  released: e.released,
  mode: e.mode,
  method: e.method,
  point: e.point,
  placeName: e.placeName ?? '',
  when: toField(e.caughtAt),
  notes: e.notes,
  photos: e.photoIds.map((id) => ({ id, blob: null })),
});
/**
 * The sheet may be showing tomorrow: nobody has caught anything there yet. Conditions of an hour to come are
 * dropped, and the form starts now.
 */
export const usable = (c: ConditionsSnapshot | null, now: UtcMs): ConditionsSnapshot | null =>
  c && c.t <= now ? c : null;
const startOf = (c: ConditionsSnapshot | null, now: UtcMs): UtcMs => {
  const past = usable(c, now);
  return past && floorHour(past.t) < floorHour(now) ? past.t : now;
};
export const fromDraft = (
  d: Draft,
  defaults: { readonly now: UtcMs; readonly mode: FishingMode; readonly species: SpeciesId | null },
): FormValues => ({
  outcome: d.outcome ?? 'catch',
  species: defaults.species,
  otherSpecies: '',
  length: '',
  weight: '',
  released: false,
  mode: defaults.mode,
  method: null,
  point: d.point,
  placeName: d.placeName ?? '',
  when: toField(startOf(d.conditions, defaults.now)),
  notes: '',
  photos: [],
});

export type FieldName = 'when' | 'length' | 'weight';
export type FormErrors = Partial<Record<FieldName, MessageKey>>;
const inRange = (v: number | null, min: number, max: number) => v === null || (v >= min && v <= max);

export function check(v: FormValues, now: UtcMs, before?: UtcMs): FormErrors {
  const errors: FormErrors = {};
  const t = fromField(v.when, before);
  if (t === null) errors.when = v.when === '' ? 'log.form.error.whenEmpty' : 'log.form.error.whenInvalid';
  else if (t < EARLIEST_CATCH) errors.when = 'log.form.error.whenTooOld';
  else if (t > now + 60_000) errors.when = 'log.form.error.whenFuture';
  if (v.outcome === 'catch') {
    if (!inRange(toNumber(v.length), 1, 400)) errors.length = 'log.form.error.length';
    if (!inRange(toNumber(v.weight), 0.001, 500)) errors.weight = 'log.form.error.weight';
  }
  return errors;
}

/** Only for values that passed `check`. */
export function toEntry(
  v: FormValues,
  about: {
    readonly id: string;
    readonly now: UtcMs;
    readonly before: CatchEntry | null;
    readonly conditions: ConditionsSnapshot | null;
  },
): CatchEntry {
  const fish = v.outcome === 'catch';
  const text = (s: string, max: number) => s.trim().slice(0, max) || null;
  return {
    id: about.id,
    outcome: v.outcome,
    caughtAt: fromField(v.when, about.before?.caughtAt) ?? about.now,
    createdAt: about.before?.createdAt ?? about.now,
    // Always later than before: an import keeps the newer one.
    updatedAt: Math.max(about.now, (about.before?.updatedAt ?? 0) + 1) as UtcMs,
    species: v.species === 'other' ? null : v.species,
    otherSpecies: v.species === 'other' ? text(v.otherSpecies, 80) : null,
    lengthCm: fish ? toNumber(v.length) : null,
    weightKg: fish ? toNumber(v.weight) : null,
    released: fish && v.released,
    mode: v.mode,
    method: v.method,
    point: v.point && { lat: v.point.lat, lon: v.point.lon },
    placeName: text(v.placeName, 120),
    notes: v.notes.trim().slice(0, 2000),
    photoIds: v.photos.map((p) => p.id),
    conditions: about.conditions,
  };
}

/** Whether a snapshot still describes that place and hour. The species matters only for the index. */
export const samePlaceAndHour = (
  a: { readonly point: LatLon | null; readonly t: UtcMs | null },
  b: { readonly point: LatLon | null; readonly t: UtcMs | null },
): boolean =>
  a.point?.lat === b.point?.lat &&
  a.point?.lon === b.point?.lon &&
  a.t !== null &&
  b.t !== null &&
  floorHour(a.t) === floorHour(b.t);
/** Sea and sky are the same for every species; the index is not, and an old one would mislead. */
export const withoutIndex = (c: ConditionsSnapshot): ConditionsSnapshot => ({
  ...c,
  score: null,
  confidence: null,
  factors: {},
});
