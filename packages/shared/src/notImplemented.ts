/** Placeholder for a function whose type is frozen and whose body belongs to a builder. */
export const notImplemented = <F extends (...args: never[]) => unknown>(name: string): F =>
  ((): never => {
    throw new Error(`${name} is not built yet`);
  }) as unknown as F;
