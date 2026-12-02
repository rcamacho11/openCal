// Moving between Day, Week and Month (docs/ui-ux.md, Motion). Later views come in from the
// right and earlier ones from the left, and the view switch's thumb stretches toward the new
// choice like a drop before it settles. Every other pill switch moves its thumb the same way.

import { cubicOut } from 'svelte/easing';

export const VIEWS = ['Day', 'Week', 'Month'];
export const SLIDE_MS = 300;
// The thumb's leading edge gets there in this time, the trailing edge in SLIDE_MS.
export const LEAD_MS = 120;

// 1 when `to` comes after `from` in the list, -1 when before, 0 when it is the same one or
// either is missing. Every pill switch uses it to know which way its thumb moves.
export function listStep(list, from, to) {
  const a = list.indexOf(from);
  const b = list.indexOf(to);
  if (a < 0 || b < 0) return 0;
  return Math.sign(b - a);
}

// Which way a switch's thumb is moving after the switch runs. A new choice starts a move from
// `shown`; running again with the same choice (a save replaces the settings object) keeps the
// move it already has, so the slide is not cut short.
export function thumbStep(list, shown, value, step) {
  return value === shown ? step : listStep(list, shown, value);
}

// 1 when `to` is later than `from`, -1 when earlier, 0 when it is the same view.
export function viewStep(from, to) {
  return listStep(VIEWS, from, to);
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
