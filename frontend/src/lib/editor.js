// The event editor (FR-15, FR-16, Figma "Event editor"): the form it edits, the body it sends to
// POST and PATCH /api/events, the length under Ends, the time picker's rows, and the plain words
// it shows when a save fails. Everything here is text for the screen to insert as text.
//
// A form is { title, sourceId, allDay, start, end, location, description }. start and end are
// local Dates. For an all-day event end is the last day, not the day after, so "Ends" shows the
// day it really ends.

import { addDays, dayKey, eventBounds, startOfDay } from './dates.js';
import { clockParts, longDate } from './clock.js';

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;

// The services a calendar can be written to, by `provider` from GET /api/sources.
const SERVICES = { proton: 'Proton', microsoft: 'Outlook', icloud: 'iCloud' };

/** "Proton", "Outlook" or "iCloud", or "the calendar" for anything else. */
export function serviceName(source) {
  return SERVICES[source?.provider] ?? 'the calendar';
}

/** Calendars an event can be added to: switched on, with editing turned on (FR-16). */
export function writableCalendars(sources) {
  return sources.filter((s) => s.enabled && s.writable);
}

/**
 * The day a new event from the + button goes on: today when it is on screen, otherwise the day
 * on screen in Day view, the first day of the week, or the 1st of the month.
 */
export function addDay(view, anchor, now, days) {
  const today = startOfDay(now);
  if (view === 'Day') return startOfDay(anchor);
  if (view === 'Month') {
    const sameMonth = anchor.getFullYear() === now.getFullYear() && anchor.getMonth() === now.getMonth();
    return sameMonth ? today : new Date(anchor.getFullYear(), anchor.getMonth(), 1);
  }
  return days.some((d) => dayKey(d) === dayKey(now)) ? today : startOfDay(days[0]);
}

/**
 * A new event on `day`. Today it starts at the next whole hour, any other day at 9:00 AM, and it
 * lasts an hour. It goes on the first writable calendar.
 */
export function newForm(day, now, calendars) {
  let start;
  if (dayKey(day) === dayKey(now)) {
    start = new Date(now);
    start.setHours(now.getHours() + 1, 0, 0, 0);
  } else {
    start = startOfDay(day);
    start.setHours(9);
  }
  return {
    title: '',
    sourceId: calendars[0]?.id ?? null,
    allDay: false,
    start,
    end: new Date(start.getTime() + HOUR_MS),
    location: '',
    description: ''
  };
}

/** The form for an event from GET /api/events. An all-day event gets 9 to 10 AM ready in case
 * All day is switched off. */
export function formFromEvent(event) {
  const { start, end } = eventBounds(event);
  let from = start;
  let to = end;
  if (event.all_day) {
    const last = end > start ? addDays(end, -1) : start;
    from = new Date(start);
    from.setHours(9);
    to = new Date(last);
    to.setHours(10);
  }
  return {
    title: event.title ?? '',
    sourceId: event.source_id,
    allDay: !!event.all_day,
    start: from,
    end: to,
    location: event.location ?? '',
    description: event.description ?? ''
  };
}

// "2026-12-01T17:30:00Z", the form the API asks for.
const utc = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');

/**
 * The body for POST /api/events (with source_id) or PATCH /api/events/{id} (with scope). An
 * all-day event sends dates with an exclusive end. Empty place and notes send null.
 */
export function eventBody(form, { scope } = {}) {
  const body = {
    title: form.title.trim(),
    start: form.allDay ? dayKey(form.start) : utc(form.start),
    end: form.allDay ? dayKey(addDays(startOfDay(form.end), 1)) : utc(form.end),
    all_day: form.allDay,
    location: form.location.trim() || null,
    description: form.description.trim() || null
  };
  if (scope) body.scope = scope;
  else body.source_id = form.sourceId;
  return body;
}

/** What stops a save, in plain words, or null when it can be saved. */
export function problem(form) {
  if (!form.title.trim()) return 'Add a title.';
  if (form.sourceId == null) return 'Pick a calendar.';
  if (form.allDay ? startOfDay(form.end) < startOfDay(form.start) : form.end <= form.start) {
    return 'The end must be after the start.';
  }
  return null;
}

/** The length under Ends: "1 hr", "1 hr 30 min", "45 min", "1 day 2 hr", or "3 days" all day. */
export function lengthLabel(form) {
  if (form.allDay) {
    const days = Math.round((startOfDay(form.end) - startOfDay(form.start)) / (24 * HOUR_MS)) + 1;
    return days > 0 ? `${days} ${days === 1 ? 'day' : 'days'}` : '';
  }
  const minutes = Math.round((form.end - form.start) / MINUTE_MS);
  if (minutes <= 0) return '';
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  const mins = minutes % 60;
  const parts = [];
  if (days) parts.push(`${days} ${days === 1 ? 'day' : 'days'}`);
  if (hours) parts.push(`${hours} hr`);
  if (mins) parts.push(`${mins} min`);
  return parts.join(' ');
}

/** A new start that keeps the event's length, so the end moves with it. */
export function moveStart(form, start) {
  const length = form.end - form.start;
  return { ...form, start, end: new Date(start.getTime() + length) };
}

/** "Tue, Dec 1" for the date fields. */
export function shortDate(date) {
  return new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' }).format(date);
}

/** "3:30 PM" for the time fields. */
export function timeText(date) {
  const { time, ampm } = clockParts(date);
  return `${time} ${ampm}`;
}

// ---------- the time picker (Figma "Event editor / 3 pick time")

export const MINUTES = [0, 15, 30, 45];

/** The seven days on the picker's Day row: the week holding `date`, from Sunday. */
export function pickerDays(date) {
  const first = addDays(startOfDay(date), -date.getDay());
  return Array.from({ length: 7 }, (_, i) => addDays(first, i));
}

/** "Tue 1" for a Day button. */
export function pickerDayLabel(day) {
  return `${new Intl.DateTimeFormat('en-US', { weekday: 'short' }).format(day)} ${day.getDate()}`;
}

/** 1 to 12 for the Hour row, and whether it is PM. */
export function hourOf(date) {
  const h = date.getHours();
  return { hour: h % 12 === 0 ? 12 : h % 12, pm: h >= 12 };
}

/** The same time on another day. */
export function withDay(date, day) {
  const next = new Date(date);
  next.setFullYear(day.getFullYear(), day.getMonth(), day.getDate());
  return next;
}

/** The same day at another hour, 1 to 12 with AM or PM. */
export function withHour(date, hour, pm) {
  const next = new Date(date);
  next.setHours((hour % 12) + (pm ? 12 : 0));
  return next;
}

/** The same hour at another minute. */
export function withMinute(date, minute) {
  const next = new Date(date);
  next.setMinutes(minute, 0, 0);
  return next;
}

// ---------- repeating events and failures

/** Proton can change only every repeat for now, so "Only this one" can't be picked there. */
export function canChangeOne(source) {
  return source?.provider !== 'proton';
}

/** "Only Tuesday, December 1": the first choice when saving or deleting a repeating event. */
export function onlyThisLabel(event) {
  return `Only ${longDate(eventBounds(event).start)}`;
}

/**
 * The banner over a form that didn't save: { title, text }. The server's own words when it gave
 * some, since they are written for people (docs/api.md, Errors), and always that the changes are
 * still here. Nothing changes on the calendar when a write fails.
 */
export function saveFailure(error, source) {
  const service = serviceName(source);
  if (error?.status == null) {
    return {
      title: 'Couldn’t reach openCal',
      text: 'Your changes are still here and nothing changed on the calendar. Tap Save to try again.'
    };
  }
  const said = error.message ? `${error.message.trim().replace(/\.?$/, '.')} ` : '';
  if (error.status === 403) {
    return { title: 'This calendar is read only', text: `${said}Your changes are still here.` };
  }
  if (error.status === 422) {
    return { title: `${service[0].toUpperCase()}${service.slice(1)} can’t make that change`, text: `${said}Your changes are still here.` };
  }
  return { title: `Couldn’t save to ${service}`, text: `${said}Your changes are still here. Tap Save to try again.` };
}

/** The line in the delete confirm when deleting failed. Nothing was deleted. */
export function deleteFailure(error) {
  if (error?.status == null) return 'Couldn’t reach openCal. Nothing was deleted. Try again.';
  const said = (error.message || 'Could not delete it.').trim().replace(/\.?$/, '.');
  return error.status === 502 ? `${said} Try again.` : said;
}

/**
 * After a save, wait until GET /api/status shows a new sync_version, so the views fetch the
 * change from the server instead of the screen changing events itself. Resolves true when it
 * came, false after `limitMs`.
 */
export async function waitForVersion({ before, check, everyMs = 1000, limitMs = 15_000, wait }) {
  const pause = wait ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
  for (let waited = 0; waited <= limitMs; waited += everyMs) {
    const status = await check().catch(() => null);
    if (status && status.sync_version !== before) return true;
    await pause(everyMs);
  }
  return false;
}
