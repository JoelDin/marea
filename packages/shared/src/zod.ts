import * as z from 'zod/mini';
import { type UtcMs } from './units.ts';

// Zod otherwise probes `new Function`, which our Content-Security-Policy blocks and logs as an error.
z.config({ jitless: true });

export { z };
export type Schema<T> = z.ZodMiniType<T>;

export const zUtcMs = z.custom<UtcMs>((v) => Number.isSafeInteger(v), 'expected whole milliseconds');
export const zLat = z.number().check(z.minimum(-90), z.maximum(90));
export const zLon = z.number().check(z.minimum(-180), z.maximum(180));
export const zUnit01 = z.number().check(z.minimum(0), z.maximum(1));
export const zHttpsUrl = z.string().check(z.regex(/^https:\/\/[^\s]+$/), z.maxLength(500));
export const zCivilDate = z.string().check(z.regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/));
/** Month and day, "05-01", for rules that repeat each year. */
export const zMonthDay = z.string().check(z.regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/));

export type ParseResult<T> =
  { readonly ok: true; readonly value: T } | { readonly ok: false; readonly issues: readonly string[] };

/** The one way to check outside data. Issues say where the problem is, for logs, never for the interface. */
export function parseWith<T>(schema: Schema<T>, input: unknown): ParseResult<T> {
  const r = z.safeParse(schema, input);
  return r.success
    ? { ok: true, value: r.data }
    : { ok: false, issues: r.error.issues.map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`) };
}
/** For our own files, where a failure is a programming error. */
export function parseOrThrow<T>(schema: Schema<T>, input: unknown, what: string): T {
  const r = parseWith(schema, input);
  if (!r.ok) throw new Error(`${what} is invalid:\n  ${r.issues.join('\n  ')}`);
  return r.value;
}
