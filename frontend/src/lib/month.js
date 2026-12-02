// What the month view shows: the title, the weekday names over the grid, and for each of the
// 42 days its events, which days belong to the month, and how many events go in "+N more".

import { dayKey } from './dates.js';

// Each day shows up to two events. A busier day puts "+N more" beside its number, so the two
// lines stay events.
export const MONTH_LINES = 2;

const fmt = (date, options) => new Intl.DateTimeFormat('en-US', options).format(date);

/** "December 2026" for the toolbar. */
export function monthTitle(date) {
  return fmt(date, { month: 'long', year: 'numeric' });
}

/** "SUN" to "SAT" for the first week of the grid, so the names follow the week start. */
export function weekdayNames(days) {
  return days.slice(0, 7).map((day) => fmt(day, { weekday: 'short' }).toUpperCase());
}

/**
 * One cell per day of the grid. `byDay` is the map from `eventsByDay`, and `month` any day in
 * the month on screen. Days from the months before and after are not `inMonth`, so they show
 * muted.
 */
export function monthCells(days, byDay, month, now, lines = MONTH_LINES) {
  const todayKey = dayKey(now);
  return days.map((day) => {
    const key = dayKey(day);
    const events = byDay.get(key) ?? [];
    return {
      day,
      key,
      date: String(day.getDate()),
      inMonth: day.getMonth() === month.getMonth() && day.getFullYear() === month.getFullYear(),
      today: key === todayKey,
      shown: events.slice(0, lines),
      more: Math.max(0, events.length - lines)
    };
  });
}
