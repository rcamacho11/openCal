// Set your location (Figma "Setup / location" and "Device / location"): the words each page
// shows for a town, its time zone and its sun times. The screens are in
// settings/LocationSetup.svelte, and the routes in docs/api.md, Location.

import { locationWords } from './settings.js';

// Search asks again this long after the last letter typed.
export const SEARCH_DELAY_MS = 150;

/** "Portland, Oregon", or "Porto, Portugal" when the town has no region of its own. */
export function townWords(place) {
  if (!place) return null;
  const second = place.region && place.region !== place.name ? place.region : place.country;
  return second ? `${place.name}, ${second}` : place.name;
}

/** "Oregon, United States", the line under a town's name. */
export function regionLine(place) {
  return [place.region, place.country].filter((p, i, all) => p && all.indexOf(p) === i).join(', ');
}

/** "45.5° N, 122.7° W". */
export const coordinateWords = (place) => locationWords(place.latitude, place.longitude);

/** "Pacific Time", the name people know a time zone by, or the IANA name if the browser has none. */
export function zoneName(timezone, at = new Date()) {
  try {
    const part = new Intl.DateTimeFormat('en-US', { timeZone: timezone, timeZoneName: 'longGeneric' })
      .formatToParts(at)
      .find((p) => p.type === 'timeZoneName');
    return part?.value ?? timezone;
  } catch {
    return timezone;
  }
}

/** "UTC−8", "UTC+5:30" or "UTC", with a real minus sign as in the design. */
export function offsetWords(minutes) {
  if (!minutes) return 'UTC';
  const sign = minutes < 0 ? '−' : '+';
  const abs = Math.abs(minutes);
  const hours = Math.floor(abs / 60);
  const rest = abs % 60;
  return `UTC${sign}${hours}${rest ? `:${String(rest).padStart(2, '0')}` : ''}`;
}

/** "7:29 AM": a time shown in the town's own time zone, since the wall moves there on save. */
export function timeIn(iso, timezone) {
  try {
    return new Intl.DateTimeFormat('en-US', { timeZone: timezone, hour: 'numeric', minute: '2-digit' }).format(
      new Date(iso)
    );
  } catch {
    return new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' }).format(new Date(iso));
  }
}

/**
 * The rows of the place card (Figma "Device / location picked"), each `{ icon, words, sub }`.
 * `details` is GET /api/places/{id}. `checkedAt` adds the Set automatically row instead of the
 * sun times.
 */
export function placeRows(details, { checkedAt = null, now = new Date() } = {}) {
  const rows = [
    { icon: 'place', words: details.name, sub: regionLine(details) },
    { icon: 'list', words: coordinateWords(details), sub: 'Latitude and longitude' },
    { icon: 'time', words: zoneName(details.timezone, now), sub: `Time zone, ${offsetWords(details.utc_offset_minutes)}` }
  ];
  if (checkedAt) {
    rows.push({ icon: 'sync', words: `Checked at ${timeIn(checkedAt, details.timezone)}`, sub: checkedDay(checkedAt, details.timezone, now) });
  } else if (details.sunrise && details.sunset) {
    rows.push(
      { icon: 'light', words: `Sunrise ${timeIn(details.sunrise, details.timezone)}`, sub: 'Today' },
      { icon: 'dark', words: `Sunset ${timeIn(details.sunset, details.timezone)}`, sub: 'Today' }
    );
  }
  return rows;
}

/** "Today, from ipapi.co" or "Yesterday, from ipapi.co" or "Nov 30, from ipapi.co". */
export function checkedDay(iso, timezone, now = new Date()) {
  const day = (d) => new Intl.DateTimeFormat('en-CA', { timeZone: timezone }).format(d);
  const then = new Date(iso);
  let words;
  if (day(then) === day(now)) words = 'Today';
  else if (day(then) === day(new Date(now.getTime() - 86_400_000))) words = 'Yesterday';
  else words = new Intl.DateTimeFormat('en-US', { timeZone: timezone, month: 'short', day: 'numeric' }).format(then);
  return `${words}, from ipapi.co`;
}

/**
 * The lead on the picked page: first run found it by itself, or a town picked by hand. Only
 * settings asks to save, since first run's button is Continue.
 */
export function pickedLead(details, { found = false, setup = false, now = new Date() } = {}) {
  const zone = zoneName(details.timezone, now);
  if (found) {
    return `Found from your internet address. The clock moves to ${zone}, and the Auto theme follows sunrise and sunset here. openCal keeps this up to date if the wall moves.`;
  }
  const lead = `The clock moves to ${zone}, and the Auto theme turns dark at sunset and light at sunrise here.`;
  return setup ? lead : `${lead} Save to use it.`;
}

/** What the Location row on the Device tab says. */
export function locationRow(settings, place) {
  const value = place ? townWords(place) : (locationWords(settings.latitude, settings.longitude) ?? 'Not set');
  const hint = settings.location_auto
    ? 'Set automatically from your internet address. It sets the time zone and sunset.'
    : 'Sets the time zone and the sunrise and sunset times. It stays on this device.';
  return { value, hint };
}

/** First run asks for the location after Wi-Fi, until it is set or skipped. */
export function needsLocationSetup({ firstRun, settings, skipped }) {
  return !!firstRun && !!settings && settings.latitude == null && !skipped;
}

export const NOT_FOUND = 'Couldn’t find your location from the internet. Type your town instead.';
