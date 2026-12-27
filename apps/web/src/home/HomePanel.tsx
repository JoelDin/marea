/** The only part of this folder in the first download: a plate that waits, and the request for the rest. */
import { type ComponentType, useEffect, useState } from 'react';
import { useI18n } from '../i18n/index.ts';
import { Plate, SafetyLine, Skeleton } from '../ui/index.tsx';

function useSlow(): boolean {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const timer = setTimeout(() => setSlow(true), 8000);
    return () => clearTimeout(timer);
  }, []);
  return slow;
}
/** The first line speaks about the sea from the start, and says that nobody has looked yet. */
export function LoadingPlate() {
  const { t } = useI18n();
  const text = t(useSlow() ? 'ui.loadingSlow' : 'ui.loading');
  return (
    <Plate spoken={t('ui.loading')} safety={<SafetyLine level="unknown">{text}</SafetyLine>}>
      <Skeleton width="200px" height="48px" />
      <Skeleton width="260px" height="18px" />
    </Plate>
  );
}

const get = async (): Promise<ComponentType> => (await import('./Answer.tsx')).default;
// Asked for at once, not when React gets here.
const first = get().catch(() => null);

export function HomePanel() {
  const [Answer, setAnswer] = useState<ComponentType | null>(null);
  const [failed, setFailed] = useState<Error | null>(null);
  useEffect(() => {
    let live = true;
    // After a failure the shell offers to retry, which mounts this again and asks again.
    first
      .then((it) => it ?? get())
      .then((it) => live && setAnswer(() => it))
      .catch((e: unknown) => live && setFailed(new Error('The answer did not load', { cause: e })));
    return () => void (live = false);
  }, []);
  if (failed) throw failed;
  return Answer ? <Answer /> : <LoadingPlate />;
}
