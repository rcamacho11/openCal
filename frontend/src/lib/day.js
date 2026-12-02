// What the day by person view shows: the title, one column per shown person, where each
// event sits on the hour grid, and the chip for events after the grid ends.

import { addDays, dayKey, eventBounds, startOfDay } from './dates.js';
import { shortTime } from './clock.js';
import { initial, personColor } from './people.js';

// The grid runs from 7 AM to its last line at 8 PM. It starts earlier when an event does.
export const FIRST_HOUR = 7;
export const LAST_HOUR = 20;

// A short event is drawn at least this tall, so its one line of text fits and it can be tapped.
export const MIN_EVENT_PX = 30;

// The column for events whose calendar isn't assigned to anyone.
export const UNASSIGNED = 'unassigned';

const fmt = (date, options) => new Intl.DateTimeFormat('en-US', options).format(date);

/** "Tuesday, December 1" for the toolbar. */
export function dayTitle(day) {
  return fmt(day, { weekday: 'long', month: 'long', day: 'numeric' });
}

/** "7 AM", "12 PM" and "12 AM" for the hour labels. */
export function hourLabel(hour) {
  const h = hour % 24;
  return `${h % 12 === 0 ? 12 : h % 12} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * Where a timed event falls on `day`, in hours from local midnight (0 to 24).
 * Read from the local clock, so a daylight saving day still lines up with its labels.
 */
export function hoursOn(event, day) {
  const { start, end } = eventBounds(event);
  const key = dayKey(day);
  const from = dayKey(start) === key ? start.getHours() + start.getMinutes() / 60 : 0;
  const to = end >= addDays(startOfDay(day), 1) ? 24 : end.getHours() + end.getMinutes() / 60;
  return { start: from, end: Math.max(to, from) };
}

/** All-day events, and timed ones that cover the whole of `day`, go in the all-day row. */
export function isAllDayOn(event, day) {
  if (event.all_day) return true;
  const { start, end } = hoursOn(event, day);
  return start === 0 && end === 24;
}

/**
 * One column per shown person, in the people bar's order, then "Unassigned" when there are
 * events with no person (or a person the list doesn't know yet). `events` is what's left
 * after the person filter, so hidden people's events are already gone.
 */
export function dayColumns(people, events) {
  const shown = people.filter((p) => p.visible !== false);
  const known = new Set(people.map((p) => p.id));
  const columns = shown.map((p) => ({
    key: p.id,
    name: p.name,
    letter: initial(p),
    color: personColor(p)
  }));
  if (events.some((e) => e.person_id == null || !known.has(e.person_id))) {
    columns.push({ key: UNASSIGNED, name: 'Unassigned', letter: '?', color: 'var(--person-slate)' });
  }
  return columns;
}

/** The column key an event belongs to. */
export function columnOf(event, people) {
  const id = event.person_id;
  return id != null && people.some((p) => p.id === id) ? id : UNASSIGNED;
}

/**
 * Timed events of one column on `day`, placed for the grid.
 * Events that overlap sit side by side: each gets a `lane`, and `lanes` is how many lanes
 * its group of overlapping events needs. Ones that start at or after the last hour go in
 * `later` instead, for the chip at the bottom. `minHours` is the shortest an event is drawn,
 * so a short one that is drawn taller than it is never covers the next.
 */
export function placeTimed(events, day, minHours = 0.5) {
  const placed = [];
  const later = [];
  for (const event of events) {
    if (isAllDayOn(event, day)) continue;
    const hours = hoursOn(event, day);
    if (hours.start >= LAST_HOUR) later.push({ event, ...hours });
    else placed.push({ event, start: hours.start, end: Math.max(hours.end, hours.start + minHours) });
  }
  placed.sort((a, b) => a.start - b.start || b.end - a.end);
  later.sort((a, b) => a.start - b.start);

  // Walk in start order. A group ends when the next event starts after everything in it.
  let group = [];
  let groupEnd = -1;
  const laneEnds = [];
  function closeGroup() {
    const lanes = Math.max(0, ...group.map((p) => p.lane + 1));
    for (const p of group) p.lanes = lanes;
    group = [];
    laneEnds.length = 0;
  }
  for (const p of placed) {
    if (p.start >= groupEnd) closeGroup();
    let lane = 0;
    while (lane < laneEnds.length && laneEnds[lane] > p.start) lane += 1;
    laneEnds[lane] = p.end;
    p.lane = lane;
    group.push(p);
    groupEnd = Math.max(groupEnd, p.end);
  }
  closeGroup();

  return { placed, later: later.map((l) => l.event) };
}

/** The first hour on the grid: 7 AM, or earlier when an event starts before it. */
export function firstHour(placedLists) {
  let first = FIRST_HOUR;
  for (const { placed } of placedLists) {
    for (const p of placed) first = Math.min(first, Math.floor(p.start));
  }
  return first;
}

/** The chip under a column for events after the grid: "Movie night, 8:00 PM" or "2 more later". */
export function laterLabel(later) {
  if (later.length === 0) return '';
  if (later.length > 1) return `${later.length} more later`;
  return `${later[0].title}, ${shortTime(eventBounds(later[0]).start)}`;
}

/** "7:30 AM to 8:30 AM" for a tall card. */
export function rangeLabel(event) {
  const { start, end } = eventBounds(event);
  return `${shortTime(start)} to ${shortTime(end)}`;
}
