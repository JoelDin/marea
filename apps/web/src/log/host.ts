import { type CatchEntry } from '@marea/shared';
import { create } from 'zustand';
import { type OpenCatchForm } from '../contracts.ts';
import { type Draft } from './formState.ts';

export type Open =
  { readonly kind: 'new'; readonly draft: Draft } | { readonly kind: 'edit'; readonly entry: CatchEntry };
/** What the form is showing. `serial` gives each opening a form of its own. */
export const useFormHost = create<{ readonly open: Open | null; readonly serial: number }>()(() => ({
  open: null,
  serial: 0,
}));
const show = (open: Open | null) => useFormHost.setState((s) => ({ open, serial: s.serial + 1 }));

export const openCatchForm: OpenCatchForm = (draft) => show({ kind: 'new', draft });
export const openNewEntry = (draft: Draft): void => show({ kind: 'new', draft });
export const openEntry = (entry: CatchEntry): void => show({ kind: 'edit', entry });
export const closeForm = (): void => show(null);
