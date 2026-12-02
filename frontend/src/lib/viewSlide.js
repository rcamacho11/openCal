// Moving between Day, Week and Month (docs/ui-ux.md, Motion). Later views come in from the
// right and earlier ones from the left, and the view switch's thumb stretches toward the new
// choice like a drop before it settles.

import { cubicOut } from 'svelte/easing';

export const VIEWS = ['Day', 'Week', 'Month'];
export const SLIDE_MS = 300;
// The thumb's leading edge gets there in this time, the trailing edge in SLIDE_MS.
export const LEAD_MS = 120;

// 1 when `to` is later than `from`, -1 when earlier, 0 when it is the same view.
export function viewStep(from, to) {
  return Math.sign(VIEWS.indexOf(to) - VIEWS.indexOf(from));
}

// CSS transitions for the thumb's left and right edges. Moving right, the right edge leads;
// moving left, the left edge does. Nothing moves with reduced motion or before a first move.
export function thumbTransition(step, reduced) {
  if (reduced || !step) return 'none';
  const lead = `${LEAD_MS}ms ease-out`;
  const trail = `${SLIDE_MS}ms ease-in-out`;
  return step > 0 ? `left ${trail}, right ${lead}` : `left ${lead}, right ${trail}`;
}

export function prefersReducedMotion() {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
}

// A Svelte transition for a pane that slides a whole width. `step()` is read when the move
// starts, so the old pane and the new one go the same way. Going out, the pane leaves toward
// -step; coming in, it arrives from +step. With reduced motion it fades instead.
export function slidePane(node, { step, out = false }) {
  if (prefersReducedMotion()) {
    return { duration: 200, css: (t) => `opacity: ${t}` };
  }
  const s = step();
  const side = out ? -s : s;
  return {
    duration: SLIDE_MS,
    easing: cubicOut,
    css: (t) => `transform: translateX(${(1 - t) * side * 100}%)`
  };
}
