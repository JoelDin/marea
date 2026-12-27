// Runs before the first paint, so that a dark or red-night screen never flashes white. A separate file because
// the security policy forbids inline scripts. The key is SETTINGS_KEY in packages/shared.
(() => {
  const root = document.documentElement;
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem('marea.settings') ?? '{}') ?? {};
  } catch {
    // Blocked or broken storage: the system theme is right.
  }
  const dark = matchMedia('(prefers-color-scheme: dark)').matches;
  root.dataset.theme = ['light', 'dark', 'night'].includes(saved.theme)
    ? saved.theme
    : dark
      ? 'dark'
      : 'light';
  if (saved.reducedMotion === 'on') root.dataset.motion = 'reduce';
})();
