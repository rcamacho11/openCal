import { describe, expect, it } from 'vitest';
import { listStep, thumbStep, thumbTransition, viewStep } from './viewSlide.js';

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

describe('listStep', () => {
  it('follows the order of any switch', () => {
    expect(listStep(['auto', 'light', 'dark'], 'auto', 'dark')).toBe(1);
    expect(listStep([1, 5, 15, 30, 60], 30, 5)).toBe(-1);
  });

  it('is 0 for the same choice or one that is not in the list', () => {
    expect(listStep(['people', 'display'], 'display', 'display')).toBe(0);
    expect(listStep([1, 5, 15], 10, 15)).toBe(0);
  });
});

describe('thumbStep', () => {
  const minutes = [1, 5, 15, 30, 60];

  it('starts a move when the choice changes', () => {
    expect(thumbStep(minutes, 5, 30, 0)).toBe(1);
    expect(thumbStep(minutes, 30, 5, 0)).toBe(-1);
  });

  // Saving a display setting replaces the whole settings object, which runs the switch again
  // with the same choice while its thumb is still moving. The move must carry on.
  it('keeps a move going when the switch runs again with the same choice', () => {
    expect(thumbStep(minutes, 30, 30, 1)).toBe(1);
    expect(thumbStep(minutes, 5, 5, -1)).toBe(-1);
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
