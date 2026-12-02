import { describe, expect, it } from 'vitest';
import { thumbTransition, viewStep } from './viewSlide.js';

describe('viewStep', () => {
  it('is 1 toward a later view', () => {
    expect(viewStep('Day', 'Week')).toBe(1);
    expect(viewStep('Week', 'Month')).toBe(1);
    expect(viewStep('Day', 'Month')).toBe(1);
  });

  it('is -1 toward an earlier view', () => {
    expect(viewStep('Month', 'Week')).toBe(-1);
    expect(viewStep('Month', 'Day')).toBe(-1);
  });

  it('is 0 for the same view', () => {
    expect(viewStep('Week', 'Week')).toBe(0);
  });
});

describe('thumbTransition', () => {
  it('leads with the right edge moving right', () => {
    expect(thumbTransition(1, false)).toBe('left 300ms ease-in-out, right 120ms ease-out');
  });

  it('leads with the left edge moving left', () => {
    expect(thumbTransition(-1, false)).toBe('left 120ms ease-out, right 300ms ease-in-out');
  });

  it('does not move with reduced motion or before a first move', () => {
    expect(thumbTransition(1, true)).toBe('none');
    expect(thumbTransition(0, false)).toBe('none');
  });
});
