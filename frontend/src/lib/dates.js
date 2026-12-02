// Date helpers for the day, week and month views.
//
// Days are local to the device. A day is a Date at local midnight, and its
// key is "YYYY-MM-DD". Ranges are [start, end) with an exclusive end.
//
// Events come from GET /api/events: timed events have UTC times like
// "2026-12-01T17:30:00Z", all-day events have dates like "2026-12-01" with an
// exclusive end.

export const SUNDAY = 0;
export const MONDAY = 1;

const DAY_KEY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Local midnight of the day that holds `date`. */
export function startOfDay(date) {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate());
}

/** The same local time `n` days later. Safe across daylight saving changes. */
export function addDays(date, n) {
  const next = new Date(date);
  next.setDate(next.getDate() + n);
  return next;
}

/** "YYYY-MM-DD" for the local day that holds `date`. */
export function dayKey(date) {
  const y = String(date.getFullYear()).padStart(4, '0');
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Local midnight of a "YYYY-MM-DD" date. */
export function parseDay(key) {
  const match = DAY_KEY.exec(key);
  if (!match) throw new Error(`Not a date: ${key}`);
  return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
}

/** First day of the week holding `date`. `weekStart` is 0 for Sunday, 1 for Monday. */
export function startOfWeek(date, weekStart = SUNDAY) {
  const day = startOfDay(date);
  const back = (day.getDay() - weekStart + 7) % 7;
  return addDays(day, -back);
}

function range(start, count) {
  const days = Array.from({ length: count }, (_, i) => addDays(start, i));
  return { start, end: addDays(start, count), days };
}

/** The one day holding `date`. */
export function dayRange(date) {
  return range(startOfDay(date), 1);
}

/** The 7 days of the week holding `date`. */
export function weekRange(date, weekStart = SUNDAY) {
  return range(startOfWeek(date, weekStart), 7);
}

/** The 1st of the month `n` months after the one holding `date`. */
export function addMonths(date, n) {
  return new Date(date.getFullYear(), date.getMonth() + n, 1);
}

/** The 6 week month grid: 42 days from the start of the week holding the 1st. */
export function monthRange(date, weekStart = SUNDAY) {
  const first = new Date(date.getFullYear(), date.getMonth(), 1);
  return range(startOfWeek(first, weekStart), 42);
}

/** Start and end of an event as Dates. All-day dates become local midnights. */
export function eventBounds(event) {
  if (event.all_day) {
    return { start: parseDay(event.start), end: parseDay(event.end) };
  }
  return { start: new Date(event.start), end: new Date(event.end) };
}

/**
 * Keys of the local days an event shows on, in order.
 * All-day ends are exclusive. A timed event shows on every day it overlaps,
 * so one across midnight shows on both days. One that ends exactly at
 * midnight does not spill into the next day, and one with no length shows on
 * its start day.
 */
export function eventDayKeys(event) {
  const { start, end } = eventBounds(event);
  const keys = [];
  let day = startOfDay(start);
  do {
    keys.push(dayKey(day));
    day = addDays(day, 1);
  } while (day < end);
  return keys;
}

function compareEvents(a, b) {
  if (a.all_day !== b.all_day) return a.all_day ? -1 : 1;
  const byStart = eventBounds(a).start - eventBounds(b).start;
  if (byStart !== 0) return byStart;
  return String(a.title).localeCompare(String(b.title));
}

/**
 * Map of day key to the events on that day, for each day in `days`.
 * Every day gets an entry, empty or not. All-day events come first, then by
 * start time, then by title.
 */
export function eventsByDay(events, days) {
  const map = new Map(days.map((day) => [dayKey(day), []]));
  for (const event of events) {
    for (const key of eventDayKeys(event)) {
      map.get(key)?.push(event);
    }
  }
  for (const list of map.values()) list.sort(compareEvents);
  return map;
}
