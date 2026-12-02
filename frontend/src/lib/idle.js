// After 2 minutes with no touch, the screen returns to today (FR-25).

export const IDLE_MS = 2 * 60_000;

// Anything a person does on the screen counts as a touch.
const ACTIVITY = ['pointerdown', 'keydown', 'wheel'];

/**
 * Calls onIdle once after `ms` with no activity on `target`, then waits for the next touch
 * before counting again. Returns a stop function.
 */
export function watchIdle(target, onIdle, ms = IDLE_MS) {
  let timer = null;
  function arm() {
    clearTimeout(timer);
    timer = setTimeout(() => {
      timer = null;
      onIdle();
    }, ms);
  }
  ACTIVITY.forEach((type) => target.addEventListener(type, arm, { capture: true, passive: true }));
  arm();
  return () => {
    clearTimeout(timer);
    ACTIVITY.forEach((type) => target.removeEventListener(type, arm, { capture: true }));
  };
}
