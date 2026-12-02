// What the settings screens say: people and their calendars, each calendar's status, the place
// on the people bar, and the display choices. Words follow design/figma/settings.js.

import { shortTime } from './clock.js';
import { ago } from './syncStatus.js';
import { PERSON_COLORS } from './week.js';

export { PERSON_COLORS };

/** "blue" to "Blue". A hex color is a calendar's own color. */
export function colorName(color) {
  if (!PERSON_COLORS.includes(color)) return 'Own color';
  return color.charAt(0).toUpperCase() + color.slice(1);
}

const ORDINALS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];
const ordinal = (n) => ORDINALS[n - 1] ?? `${n}th`;
const capital = (words) => words.charAt(0).toUpperCase() + words.slice(1);

/** "Blue, first on the people bar", "Rose, last on the people bar". */
export function personSummary(person, people) {
  const index = people.findIndex((p) => p.id === person.id);
  const place = index === people.length - 1 && index > 0 ? 'last' : ordinal(index + 1);
  return `${colorName(person.color)}, ${place} on the people bar`;
}

/** "First of 5", for the edit person sheet. */
export function placeWords(person, people) {
  const index = people.findIndex((p) => p.id === person.id);
  return `${capital(ordinal(index + 1))} of ${people.length}`;
}

/**
 * The people list with one person moved a place left (-1) or right (1), and the sort_order
 * changes to save. Every place is renumbered from 0, so old gaps or ties can't block a move.
 */
export function movePerson(people, id, step) {
  const from = people.findIndex((p) => p.id === id);
  const to = from + step;
  if (from < 0 || to < 0 || to >= people.length) return { people, changes: [] };
  const list = [...people];
  [list[from], list[to]] = [list[to], list[from]];
  const changes = [];
  const moved = list.map((p, i) => {
    if (p.sort_order === i) return p;
    changes.push({ id: p.id, sort_order: i });
    return { ...p, sort_order: i };
  });
  return { people: moved, changes };
}

/** The first person color nobody has yet, so a new person stands out. */
export function nextColor(people) {
  const used = new Set(people.map((p) => p.color));
  return PERSON_COLORS.find((key) => key !== 'slate' && !used.has(key)) ?? 'blue';
}

/** A renamed person keeps a letter avatar in step with their name. */
export function renameChanges(person, name) {
  const changes = { name };
  if (!person.avatar || person.avatar.length <= 1) changes.avatar = name.charAt(0).toUpperCase();
  return changes;
}

/** A person's calendars, or the ones with no person when personId is null. */
export const calendarsOf = (personId, sources) => sources.filter((s) => (s.person_id ?? null) === personId);

/** Calendars whose person is gone or was never set. They get an "Unassigned" row. */
export function unassigned(sources, people) {
  const ids = new Set(people.map((p) => p.id));
  return sources.filter((s) => s.person_id == null || !ids.has(s.person_id));
}

/** "4 calendars", "1 calendar", "No calendars". */
export function calendarCount(n) {
  if (n === 0) return 'No calendars';
  return `${n} calendar${n === 1 ? '' : 's'}`;
}

/** The chip beside a calendar's name. */
export function sourceChip(source) {
  if (source.provider === 'proton') return 'Proton';
  return source.source_label === 'Share link' ? 'Share link' : 'File';
}

const isLink = (source) => sourceChip(source) === 'Share link';
const DAY = { month: 'short', day: 'numeric' };
const dayWords = (iso) => new Intl.DateTimeFormat('en-US', DAY).format(new Date(iso));
const dayAndTime = (iso) => `${dayWords(iso)}, ${shortTime(new Date(iso))}`;

/**
 * The dot and words under a calendar's name in the list: { tone, words }.
 * Off wins, then a sign-in that needs reconnecting, then a failed check, then the last sync.
 */
export function rowStatus(source, now = new Date()) {
  if (!source.enabled) return { tone: 'muted', words: 'Turned off, so its events are hidden' };
  if (source.account_status === 'reconnect_needed') {
    const since = source.last_synced_at ? ` Showing events from ${dayWords(source.last_synced_at)}.` : '';
    return { tone: 'error', words: `Waiting to reconnect.${since}` };
  }
  if (source.last_error) {
    const what = isLink(source) ? 'this link' : 'this calendar';
    return { tone: 'error', words: `Could not reach ${what}. Tap to check it.` };
  }
  if (source.last_synced_at) {
    return { tone: 'success', words: `Synced ${ago(Math.max(0, now - new Date(source.last_synced_at)))}` };
  }
  return { tone: 'muted', words: 'Syncing…' };
}

// The backend's exact words when Google refuses a calendar's public address (share_link.py).
// The screen never shows the server's words, only its own for the ones it knows.
const GOOGLE_NOT_PUBLIC = "Google says this calendar isn't public";

/** Whether a pasted link is Google's public address, which only works for a public calendar. */
export function googlePublic(link) {
  try {
    const url = new URL(link.trim().replace(/^webcal:\/\//i, 'https://'));
    return url.hostname.toLowerCase() === 'calendar.google.com' && url.pathname.includes('/public/');
  } catch {
    return false;
  }
}

/** The longer status at the top of a calendar's sheet: { tone, words }. */
export function sheetStatus(source, now = new Date()) {
  const row = rowStatus(source, now);
  if (!source.enabled || source.account_status === 'reconnect_needed') return row;
  if (source.last_error === GOOGLE_NOT_PUBLIC) {
    return {
      tone: 'error',
      words:
        'Google says this calendar isn’t public, so openCal can’t read it. Replace the link with its Secret address in iCal format, or the link you subscribed with.'
    };
  }
  if (source.last_error) {
    const what = isLink(source) ? 'this link' : 'this calendar';
    const since = source.last_synced_at
      ? ` since ${dayAndTime(source.last_synced_at)}. Its events from then stay on the wall.`
      : '.';
    const next = isLink(source) ? ' If the link was turned off, replace it.' : '';
    return { tone: 'error', words: `Could not reach ${what}${since}${next}` };
  }
  if (row.tone === 'success') {
    const n = source.event_count ?? 0;
    return { tone: 'success', words: `${row.words}. ${n} event${n === 1 ? '' : 's'}.` };
  }
  return row;
}

/** The color a calendar's events use: its own, or its person's. */
export function calendarColor(source, person) {
  return source.color_override ?? person?.color ?? 'slate';
}

/** "Same as Alex" while a calendar uses its person's color. */
export function calendarColorHint(source, person) {
  if (!source.color_override || source.color_override === person?.color) {
    return person ? `Same as ${person.name}` : 'Same as its person';
  }
  return 'Its own color';
}

// ---------- display ----------

export const THEME_CHOICES = [
  ['auto', 'Auto'],
  ['light', 'Light'],
  ['dark', 'Dark']
];

export const WEEK_START_CHOICES = [
  [0, 'Sunday'],
  [1, 'Monday']
];

export const REFRESH_CHOICES = [
  [1, '1 min'],
  [5, '5 min'],
  [15, '15 min'],
  [30, '30 min'],
  [60, '1 hour']
];

/** The hint under Theme. theme is GET /api/theme, which has today's sunset in auto. */
export function themeHint(mode, theme) {
  if (mode === 'light') return 'Stays light all day and night.';
  if (mode === 'dark') return 'Stays dark all day and night.';
  if (theme?.sunset) return `Auto turns dark at sunset (${shortTime(new Date(theme.sunset))} today) and light at sunrise.`;
  return 'Auto turns dark at sunset and light at sunrise.';
}

/** The header's theme button goes Auto, Light, Dark and round again. */
export function nextThemeMode(mode) {
  const i = THEME_CHOICES.findIndex(([key]) => key === mode);
  return THEME_CHOICES[(i + 1) % THEME_CHOICES.length][0];
}

/** "45.5° N, 122.7° W", or null when no location is set. */
export function locationWords(latitude, longitude) {
  if (latitude == null || longitude == null) return null;
  const part = (value, plus, minus) => `${Math.abs(value).toFixed(1)}° ${value < 0 ? minus : plus}`;
  return `${part(latitude, 'N', 'S')}, ${part(longitude, 'E', 'W')}`;
}

/**
 * Reads typed coordinates. Returns { latitude, longitude } or { error } with plain words.
 * Both empty clears the location.
 */
export function parseLocation(latitudeText, longitudeText) {
  const lat = String(latitudeText ?? '').trim();
  const lon = String(longitudeText ?? '').trim();
  if (!lat && !lon) return { latitude: null, longitude: null };
  const latitude = Number(lat);
  const longitude = Number(lon);
  if (!lat || !Number.isFinite(latitude) || latitude < -90 || latitude > 90) {
    return { error: 'Latitude is a number from -90 to 90.' };
  }
  if (!lon || !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
    return { error: 'Longitude is a number from -180 to 180.' };
  }
  return { latitude, longitude };
}
