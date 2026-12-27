import { type ReactNode, useContext, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { SheetSlotsContext } from '../ui/index.tsx';
import { useShell } from './shell.ts';

/**
 * `HomePanel` is always mounted, because the plate never leaves the screen. What it puts inside `HomeSheet` is
 * drawn in the sheet, or in the side panel, only while no place and no list is open. `SheetHead` works inside.
 */
export function HomeSheet({ children }: { readonly children: ReactNode }) {
  const home = useShell((s) => s.home);
  if (!home) return null;
  return createPortal(<SheetSlotsContext value={home.slots}>{children}</SheetSlotsContext>, home.element);
}

/** The other end, inside the sheet. */
export function HomeSlot() {
  const slots = useContext(SheetSlotsContext);
  const [element, setElement] = useState<Element | null>(null);
  useEffect(() => {
    if (!element) return;
    useShell.setState({ home: { element, slots } });
    return () => useShell.setState({ home: null });
  }, [element, slots]);
  return <div ref={setElement} />;
}
