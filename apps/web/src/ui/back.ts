/**
 * Back closes the dialog on top, as people expect from an app on a phone. Each open dialog has one entry of its own
 * in the history, with the same address. `have` and `open` are made equal after every change.
 */
const open: { readonly close: () => void }[] = [];
let ownSteps = 0;

const depth = (state: unknown): number =>
  typeof state === 'object' && state !== null && 'dialogs' in state && typeof state.dialogs === 'number'
    ? state.dialogs
    : 0;

function settle(): void {
  const have = depth(history.state);
  if (have > open.length) {
    ownSteps++;
    history.go(open.length - have);
  } else for (let n = have + 1; n <= open.length; n++) history.pushState({ dialogs: n }, '');
}

/** Returns what to do when the dialog leaves the screen. */
export function openWithBack(close: () => void): () => void {
  const entry = { close };
  open.push(entry);
  // After the whole change: a dialog that gives way to another keeps the same entry.
  queueMicrotask(settle);
  return () => {
    open.splice(open.indexOf(entry), 1);
    queueMicrotask(settle);
  };
}

/** For the router. True when the step was about a dialog, so the address says nothing new. */
export function backWasForDialog(): boolean {
  if (ownSteps > 0) {
    ownSteps--;
    return true;
  }
  const top = open.at(-1);
  if (!top || depth(history.state) >= open.length) return false;
  top.close();
  // A form with something unsaved asks first and stays: it needs its entry again.
  setTimeout(settle);
  return true;
}

/** After a reload no dialog is open. */
export const forgetDialogs = (): void => {
  if (depth(history.state) > 0) history.replaceState(null, '');
};
/** A place opened from a dialog takes the entry of the dialog: Back then goes to what was before it. */
export const inDialogEntry = (): boolean => depth(history.state) > 0;
