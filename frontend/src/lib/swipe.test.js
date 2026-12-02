import { describe, expect, it } from 'vitest';
import { swipeDirection } from './swipe.js';

describe('swipeDirection', () => {
  it('goes to the next week on a swipe to the left', () => {
    expect(swipeDirection(-120, 10)).toBe('next');
  });

  it('goes to the previous week on a swipe to the right', () => {
    expect(swipeDirection(120, -10)).toBe('previous');
  });

  it('ignores a tap or a short drag', () => {
    expect(swipeDirection(0, 0)).toBe(null);
    expect(swipeDirection(40, 0)).toBe(null);
  });

  it('ignores a mostly vertical drag', () => {
    expect(swipeDirection(80, 100)).toBe(null);
  });
});
