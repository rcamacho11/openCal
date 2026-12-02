// Applies light or dark from GET /api/theme. The server decides, including sunrise and sunset.

export const FADE_MS = 1500;

let fadeTimer = null;

// Sets data-theme on <html>. With fade, every color eases over 1.5 seconds (see app.css).
// Returns true when the theme changed.
export function applyTheme(effective, { fade = true, root = document.documentElement } = {}) {
  if (effective !== 'light' && effective !== 'dark') return false;
  if (root.dataset.theme === effective) return false;
  if (fade) {
    root.classList.add('theme-fade');
    clearTimeout(fadeTimer);
    fadeTimer = setTimeout(() => root.classList.remove('theme-fade'), FADE_MS);
  }
  root.dataset.theme = effective;
  return true;
}
