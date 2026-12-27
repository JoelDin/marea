/** Whether the last action came from the keyboard: only then does a new panel take the focus. */
let keyboard = false;
if (typeof document !== 'undefined') {
  document.addEventListener('keydown', () => (keyboard = true), { capture: true, passive: true });
  document.addEventListener('pointerdown', () => (keyboard = false), { capture: true, passive: true });
}
export const usingKeyboard = (): boolean => keyboard;
