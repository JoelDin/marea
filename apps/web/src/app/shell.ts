import { create } from 'zustand';
import { type SheetPosition } from '../contracts.ts';
import { type SheetSlots } from '../ui/sheet.tsx';
import { useApp } from './store.ts';

/**
 * State of the layout, apart from the app store because it is not shared by link nor saved. Any part may read it
 * and move the sheet: the no-safe-window screen opens it at half.
 */
interface ShellState {
  readonly sheet: SheetPosition;
  /** Pixels of the map covered by the sheet once it is still. 0 when the detail is a side panel. */
  readonly covered: number;
  readonly dialog: 'species' | 'layers' | 'search' | 'more' | 'favourites' | null;
  /** The plate has said something, good or bad. The map starts then: before, it only slows the answer down. */
  readonly answered: boolean;
  /** Where `HomeSheet` draws. null while another panel is open. */
  readonly home: { readonly element: Element; readonly slots: SheetSlots | null } | null;
  setSheet: (sheet: SheetPosition) => void;
  openDialog: (dialog: ShellState['dialog']) => void;
}
export const useShell = create<ShellState>()((set) => ({
  sheet: 'low',
  covered: 0,
  answered: false,
  dialog: null,
  home: null,
  setSheet: (sheet) => set({ sheet }),
  openDialog: (dialog) => set({ dialog }),
}));

/** Opening a place or a list shows it at half; going back home leaves the map free again. */
export function followPanels(): void {
  const place = (kind: string) =>
    useShell.setState({ sheet: kind === 'home' ? 'low' : 'half', dialog: null });
  place(useApp.getState().panel.kind);
  // Before the first choice the sheet holds the notice and the question about the species.
  if (useApp.getState().panel.kind === 'home' && useApp.getState().settings.noticeAccepted === null)
    useShell.setState({ sheet: 'half' });
  useApp.subscribe(
    (s) => s.panel,
    (panel) => place(panel.kind),
  );
}
