// What the search panel shows (Figma "Search"). The server reads the query and finds the events
// (GET /api/events/search); this groups them, words the rows, and works out where a result
// takes the screen. Everything here is text for the panel to insert as text, never HTML.

import { dayKey, eventBounds, parseDay, startOfDay } from './dates.js';
import { shortTime } from './clock.js';
import { visibleEvents } from './people.js';

// Waits this long after the last key before asking the server.
export const SEARCH_WAIT_MS = 250;
// How long a found event stays outlined after search takes the screen to it.
export const FOUND_MS = 4000;

// Examples under an empty field. Tapping one searches for it.
export const TRY = ['soccer', 'Maya', 'Friday', 'Dec 24', '3:30', 'video call', 'karate'];

const fmt = (date, options) => new Intl.DateTimeFormat('en-US', options).format(date);

/**
 * "Coming up" then "Earlier", leaving out hidden people and empty groups. For a day search
 * the events are that day's, under "On this day".
 */
export function resultGroups(answer, now, hidden) {
  const events = visibleEvents(answer?.events ?? [], hidden);
  if (answer?.day) return answer.span === 'day' && events.length ? [['On this day', events]] : [];
  const upcoming = events.filter((e) => eventBounds(e).end > now);
  const earlier = events.filter((e) => eventBounds(e).end <= now);
  return [
    ['Coming up', upcoming],
    ['Earlier', earlier]
  ].filter((g) => g[1].length);
}

/** "Today, 3:30 PM", "Wed, Dec 2, 3:30 PM", "Fri, Dec 4, all day". A year is added when it isn't this year. */
export function whenLabel(event, now) {
  const { start } = eventBounds(event);
  let day;
  if (dayKey(start) === dayKey(now)) day = 'Today';
  else {
    day = fmt(start, { weekday: 'short', month: 'short', day: 'numeric' });
    if (start.getFullYear() !== now.getFullYear()) day += `, ${start.getFullYear()}`;
  }
  return `${day}, ${event.all_day ? 'all day' : shortTime(start)}`;
}

/** The "Go to" row for a day search: "Friday, December 4", "December 2027" or "2027". */
export function goToLabel(answer, now) {
  const day = parseDay(answer.day);
  if (answer.span === 'year') return String(day.getFullYear());
  if (answer.span === 'month') {
    const sameYear = day.getFullYear() === now.getFullYear();
    return fmt(day, sameYear ? { month: 'long' } : { month: 'long', year: 'numeric' });
  }
  const sameYear = day.getFullYear() === now.getFullYear();
  return fmt(day, sameYear ? { weekday: 'long', month: 'long', day: 'numeric' }
    : { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

/** The local day a result takes the screen to: the day the event starts. */
export function eventDay(event) {
  return startOfDay(eventBounds(event).start);
}

/** "No events match “karate”". */
export function nothingLabel(query) {
  return `No events match “${query.trim()}”`;
}

// The results panel's height after Done.
export const PANEL_HEIGHT = 380;
const GAP = 16;

/**
 * The results panel's height and the gap under it, in px, for the stage of `stage` px under the
 * header. The calendar keeps its height below them, so these move it. With the keyboard up the
 * panel ends 16 px above the keyboard and the gap pushes the calendar out of the bottom, so it
 * slides all the way off instead of stopping behind the keyboard. Closed, both are 0.
 */
export function panelSpace({ open, keyboardUp, stage, keyboard }) {
  if (!open) return { height: 0, gap: 0 };
  if (!keyboardUp) return { height: PANEL_HEIGHT, gap: GAP };
  // The stage ends 24 px above the bottom of the screen (the outer padding), so stage + 24 is
  // the distance from the panel's top to the bottom of the screen.
  return { height: stage + 24 - keyboard - GAP, gap: keyboard + GAP };
}
