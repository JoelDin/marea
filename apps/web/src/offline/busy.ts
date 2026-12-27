/** Work the user would lose if the page reloaded: an open form, a file being read, an area being saved. */
const busy = new Set<string>();
const waiting = new Set<() => void>();

export function setBusy(what: string, on: boolean): void {
  if (on) busy.add(what);
  else busy.delete(what);
  if (busy.size > 0) return;
  const run = [...waiting];
  waiting.clear();
  run.forEach((f) => f());
}
/** Now, or as soon as nothing would be lost. */
export function whenIdle(run: () => void): void {
  if (busy.size === 0) run();
  else waiting.add(run);
}
