import { type AppError, type CatchEntry, type Result, appError, err } from '@marea/shared';
import { useCallback, useEffect, useState } from 'react';
import { useServices } from '../app/services.ts';

export type LogState =
  | { readonly status: 'loading' }
  | { readonly status: 'error'; readonly error: AppError }
  | { readonly status: 'ready'; readonly entries: readonly CatchEntry[] };

/** Every entry, newest first, kept up to date with changes made here or in another tab. */
export function useLog(): { readonly state: LogState; readonly retry: () => void } {
  const { device } = useServices();
  const [state, setState] = useState<LogState>({ status: 'loading' });
  const read = useCallback(
    async (isCurrent: () => boolean) => {
      const r = await device.catches();
      if (isCurrent())
        setState(r.ok ? { status: 'ready', entries: r.value } : { status: 'error', error: r.error });
    },
    [device],
  );
  useEffect(() => {
    let latest = 0;
    let mounted = true;
    const run = () => {
      const mine = ++latest;
      void read(() => mounted && mine === latest);
    };
    run();
    const stop = device.subscribe(run);
    return () => {
      mounted = false;
      stop();
    };
  }, [device, read]);
  const retry = useCallback(() => {
    setState({ status: 'loading' });
    void read(() => true);
  }, [read]);
  return { state, retry };
}

/** Address of a stored photo for an `img`. null while it loads or when it is gone. */
export function usePhoto(id: string | null): string | null {
  const { device } = useServices();
  const [shown, setShown] = useState<{ readonly id: string; readonly url: string } | null>(null);
  useEffect(() => {
    if (!id) return;
    let url: string | null = null;
    let mounted = true;
    void device.photo(id).then((r) => {
      if (!r.ok || !mounted) return;
      url = URL.createObjectURL(r.value);
      setShown({ id, url });
    });
    return () => {
      mounted = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [device, id]);
  return shown?.id === id ? shown.url : null;
}

/**
 * Deletes an entry and returns what puts it back, photos included. The photos are read first: when one cannot
 * be read, nothing is deleted.
 */
export async function removeWithUndo(
  device: ReturnType<typeof useServices>['device'],
  entry: CatchEntry,
): Promise<Result<() => Promise<Result<void>>>> {
  const photos = new Map<string, Blob>();
  for (const id of entry.photoIds) {
    const r = await device.photo(id);
    if (r.ok) photos.set(id, r.value);
    else if (r.error.code !== 'notFound') return err(appError(r.error.code));
  }
  const removed = await device.removeCatch(entry.id);
  if (!removed.ok) return removed;
  return { ok: true, value: () => device.saveCatch(entry, photos) };
}
