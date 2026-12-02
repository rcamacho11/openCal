// The event search just took the screen to. Day, week and month views outline it in accent for
// a few seconds (Figma "Search / 6 found"), then the outline fades. One shared value, so the
// views don't need a new prop each.

export const found = $state({ id: null });

let timer = null;

/** Outlines the event with this id for `ms`, replacing any outline already showing. */
export function showFound(id, ms) {
  clearTimeout(timer);
  found.id = id;
  timer = setTimeout(() => {
    found.id = null;
    timer = null;
  }, ms);
}

/** Takes the outline away at once, for the idle return to today. */
export function clearFound() {
  clearTimeout(timer);
  timer = null;
  found.id = null;
}
