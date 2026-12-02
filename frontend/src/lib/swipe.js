// Swipe left or right to move a day or a week (FR-24).

// A swipe needs this many pixels sideways, and must be mostly sideways, so a tap or a
// scroll isn't taken for one.
export const SWIPE_MIN_PX = 60;

/** 'next' for a swipe to the left, 'previous' for one to the right, or null. */
export function swipeDirection(dx, dy) {
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  return dx < 0 ? 'next' : 'previous';
}

/** Svelte action: `use:swipe={(direction) => ...}`. Works with touch and the mouse. */
export function swipe(node, onSwipe) {
  let handler = onSwipe;
  let from = null;

  function down(event) {
    if (event.isPrimary) from = { x: event.clientX, y: event.clientY };
  }
  function up(event) {
    if (!from || !event.isPrimary) return;
    const direction = swipeDirection(event.clientX - from.x, event.clientY - from.y);
    from = null;
    if (direction) handler(direction);
  }
  function cancel() {
    from = null;
  }

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', cancel);
  return {
    update(next) {
      handler = next;
    },
    destroy() {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
    }
  };
}
