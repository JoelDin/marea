/**
 * Configuration is read and checked on first use, so a page that needs only one file does not pay for all.
 * A broken file stops the app with the exact path of the mistake: it never runs on half-valid numbers.
 */
export function lazy<T>(read: () => T): () => T {
  let value: { readonly v: T } | undefined;
  return () => (value ??= { v: read() }).v;
}
