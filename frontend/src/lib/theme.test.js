import { afterEach, describe, expect, it, vi } from 'vitest';
import { FADE_MS, applyTheme } from './theme.js';

// A stand-in for <html>, since the tests run without a browser.
function fakeRoot(theme = 'light') {
  const classes = new Set();
  return {
    dataset: { theme },
    classList: { add: (c) => classes.add(c), remove: (c) => classes.delete(c) },
    classes
  };
}

describe('applyTheme', () => {
  afterEach(() => vi.useRealTimers());

  it('switches with a 1.5 second fade', () => {
    vi.useFakeTimers();
    const root = fakeRoot('light');
    expect(applyTheme('dark', { root })).toBe(true);
    expect(root.dataset.theme).toBe('dark');
    expect(root.classes.has('theme-fade')).toBe(true);
    vi.advanceTimersByTime(FADE_MS);
    expect(FADE_MS).toBe(1500);
    expect(root.classes.has('theme-fade')).toBe(false);
  });

  it('switches without a fade when asked', () => {
    const root = fakeRoot('light');
    applyTheme('dark', { root, fade: false });
    expect(root.dataset.theme).toBe('dark');
    expect(root.classes.has('theme-fade')).toBe(false);
  });

  it('does nothing when the theme is the same or unknown', () => {
    const root = fakeRoot('dark');
    expect(applyTheme('dark', { root })).toBe(false);
    expect(applyTheme('auto', { root })).toBe(false);
    expect(root.dataset.theme).toBe('dark');
    expect(root.classes.has('theme-fade')).toBe(false);
  });
});
