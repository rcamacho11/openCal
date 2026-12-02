// Swipe left or right to move a day, a week or a month (FR-24).

// A swipe needs this many pixels sideways, and must be mostly sideways, so a tap or a
// scroll isn't taken for one.
export const SWIPE_MIN_PX = 60;

/** 'next' for a swipe to the left, 'previous' for one to the right, or null. */
export function swipeDirection(dx, dy) {
  if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.5) return null;
  return dx < 0 ? 'next' : 'previous';
}

/**
 * Svelte action: `use:swipe={(direction) => ...}`. Works with touch and the mouse.
 * The click that follows a swipe is swallowed, so a swipe across a month day doesn't open it.
 */
export function swipe(node, onSwipe) {
  let handler = onSwipe;
  let from = null;
  let swiped = false;

  function click(event) {
    if (!swiped) return;
    swiped = false;
    event.stopPropagation();
    event.preventDefault();
  }
  function down(event) {
    swiped = false;
    if (event.isPrimary) from = { x: event.clientX, y: event.clientY };
  }
  function up(event) {
    if (!from || !event.isPrimary) return;
    const direction = swipeDirection(event.clientX - from.x, event.clientY - from.y);
    from = null;
    if (!direction) return;
    swiped = true;
    handler(direction);
  }
  function cancel() {
    from = null;
  }

  node.addEventListener('pointerdown', down);
  node.addEventListener('pointerup', up);
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('click', click, true);
  return {
    update(next) {
      handler = next;
    },
    destroy() {
      node.removeEventListener('pointerdown', down);
      node.removeEventListener('pointerup', up);
      node.removeEventListener('pointercancel', cancel);
      node.removeEventListener('click', click, true);
    }
  };
}
