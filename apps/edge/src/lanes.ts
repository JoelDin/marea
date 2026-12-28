/** Runs work a few at a time for each name; the rest waits in order. */
export function lanes(atOnce: number): <T>(name: string, work: () => Promise<T>) => Promise<T> {
  const running = new Map<string, number>();
  const waiting = new Map<string, (() => void)[]>();
  return async (name, work) => {
    const now = running.get(name) ?? 0;
    if (now < atOnce) running.set(name, now + 1);
    // The place passes straight to the next in line, so the count stays.
    else await new Promise<void>((start) => waiting.set(name, [...(waiting.get(name) ?? []), start]));
    try {
      return await work();
    } finally {
      const next = waiting.get(name)?.shift();
      if (next) next();
      else running.set(name, (running.get(name) ?? 1) - 1);
    }
  };
}
