import { type Spot, type UtcMs } from '@marea/shared';
import { create } from 'zustand';

export interface Proposal {
  readonly spot: Spot;
  /** Hours the plate names; null when it says that no hour stands out. */
  readonly window: { readonly start: UtcMs; readonly end: UtcMs } | null;
}
/** What the plate proposes, so that the map marks that spot and no other. null = the plate proposes nothing. */
export const useProposal = create<{ readonly proposal: Proposal | null }>()(() => ({ proposal: null }));
