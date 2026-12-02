// What the week view shows for each day and event: the range title, card colors,
// the time line on a card, which cards look past, and how many cards fit in a column.

import { addDays, dayKey, eventBounds } from './dates.js';
import { shortTime } from './clock.js';

// The person color keys in tokens.css. A calendar can also override with "#rrggbb".
export const PERSON_COLORS = ['blue', 'purple', 'rose', 'green', 'amber', 'teal', 'orange', 'slate'];
const HEX = /^#[0-9a-fA-F]{6}$/;

/**
 * CSS values for an event's dot (and all-day pill) and card tint.
 * Only known keys and plain hex colors get through, so nothing else ends up in a style.
 * Events with no person, or a color we don't know, use slate.
 */
export function eventColors(event) {
  const color = event.color;
  if (typeof color === 'string' && HEX.test(color)) {
    return { dot: color, tint: `color-mix(in srgb, ${color} 18%, var(--theme-surface))` };
  }
  const key = PERSON_COLORS.includes(color) ? color : 'slate';
  return { dot: `var(--person-${key})`, tint: `var(--person-${key}-tint)` };
}

const MONTH_DAY = { month: 'short', day: 'numeric' };
const fmt = (date, options) => new Intl.DateTimeFormat('en-US', options).format(date);

/**
 * The toolbar title for a range of days: "Nov 29 to Dec 5, 2026", "Dec 6 to 12, 2026",
 * or "Dec 27, 2026 to Jan 2, 2027" when the week crosses a year.
 */
export function rangeTitle(days) {
  const first = days[0];
  const last = days[days.length - 1];
  if (first.getFullYear() !== last.getFullYear()) {
    const withYear = { ...MONTH_DAY, year: 'numeric' };
    return `${fmt(first, withYear)} to ${fmt(last, withYear)}`;
  }
  const end = first.getMonth() === last.getMonth() ? String(last.getDate()) : fmt(last, MONTH_DAY);
  return `${fmt(first, MONTH_DAY)} to ${end}, ${last.getFullYear()}`;
}

/** "SUN" and "29" for a day header. */
export function dayHeader(day) {
  return { weekday: fmt(day, { weekday: 'short' }).toUpperCase(), date: String(day.getDate()) };
}

/**
 * The small line above a timed card's title on `day`: its start time, "Until 1:00 AM" on
 * the day after one that crossed midnight, or "All day" for a middle day of a long event.
 */
export function timeLabel(event, day) {
  const { start, end } = eventBounds(event);
  if (dayKey(start) === dayKey(day)) return shortTime(start);
  if (end <= addDays(day, 1)) return `Until ${shortTime(end)}`;
  return 'All day';
}

/** A timed event on today's column that has ended. It shows at 60% opacity. */
export function isPast(event, day, now) {
  if (event.all_day || dayKey(day) !== dayKey(now)) return false;
  return eventBounds(event).end <= now;
}

/**
 * How many items fit in a column, given each item's bottom edge measured from the top of
 * the column body. If they don't all fit, room is kept at the bottom for the "+N more" chip.
 */
export function fitCount(bottoms, available, chipRoom) {
  if (bottoms.length === 0 || bottoms[bottoms.length - 1] <= available) return bottoms.length;
  const room = available - chipRoom;
  let count = 0;
  while (count < bottoms.length && bottoms[count] <= room) count += 1;
  return count;
}
