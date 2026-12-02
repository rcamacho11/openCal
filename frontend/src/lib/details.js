// What the event details sheet shows (FR-23): the day and hours, the person, the calendar and
// the notes. Everything here is text for the sheet to insert as text, never HTML.

import { addDays, dayKey, eventBounds } from './dates.js';
import { clockParts, longDate } from './clock.js';

/**
 * The two time lines under the clock icon.
 * Timed, one day: ["Tuesday, December 1", "3:30 to 5:00 PM"], or "11:30 AM to 1:00 PM" when the
 * half of the day changes. Across midnight: ["Tuesday, December 1 to Wednesday, December 2",
 * "11:00 PM to 1:00 AM"]. All day: ["Tuesday, December 1", "All day"], with "to <last day>"
 * when it is longer. An event that ends at midnight stays on its own day.
 */
export function whenLines(event) {
  const { start, end } = eventBounds(event);
  if (event.all_day) {
    const last = end > start ? addDays(end, -1) : start;
    return [daySpan(start, last), 'All day'];
  }
  // The last moment of the event, so one that ends at midnight doesn't reach the next day.
  const last = end > start ? new Date(end.getTime() - 1) : start;
  const from = clockParts(start);
  const to = clockParts(end);
  const sameHalf = dayKey(start) === dayKey(last) && from.ampm === to.ampm;
  const hours = sameHalf
    ? `${from.time} to ${to.time} ${to.ampm}`
    : `${from.time} ${from.ampm} to ${to.time} ${to.ampm}`;
  return [daySpan(start, last), hours];
}

function daySpan(first, last) {
  if (dayKey(first) === dayKey(last)) return longDate(first);
  return `${longDate(first)} to ${longDate(last)}`;
}

/** The event's person from the people list, or null when it has none the screen knows. */
export function personOf(event, people) {
  if (event.person_id == null) return null;
  return people.find((p) => p.id === event.person_id) ?? null;
}

/** The event's calendar from GET /api/sources, or null when it isn't in the list. */
export function calendarOf(event, sources) {
  return sources.find((s) => s.id === event.source_id) ?? null;
}

/** The notes with blank space trimmed off the ends, or null when there are none. */
export function notesText(description) {
  if (typeof description !== 'string') return null;
  const text = description.trim();
  return text === '' ? null : text;
}
