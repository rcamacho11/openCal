// Fetch wrappers for docs/api.md, and the polling the shell runs.

const TIMEOUT_MS = 10_000;

export const STATUS_EVERY_MS = 30_000;
export const THEME_EVERY_MS = 60_000;

// Any failure (no answer, a timeout, a proxy error) throws, so callers can show "Offline".
export async function getJSON(path, fetcher = fetch) {
  const response = await fetcher(path, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
}

export const getStatus = (fetcher) => getJSON('/api/status', fetcher);
export const getTheme = (fetcher) => getJSON('/api/theme', fetcher);
export const getSources = (fetcher) => getJSON('/api/sources', fetcher);
export const getSettings = (fetcher) => getJSON('/api/settings', fetcher);
export const getPeople = (fetcher) => getJSON('/api/people', fetcher);

// A plain message for a failed change: the server's own words when it sent some, since they are
// written for people and never quote the value sent (docs/api.md, Errors).
const FAILED = 'openCal could not save that. Try again.';

async function failure(path, response, fallback = FAILED) {
  let detail = null;
  try {
    detail = (await response.json())?.detail;
  } catch {
    // No JSON body.
  }
  const error = new Error(typeof detail === 'string' && detail ? detail : fallback);
  error.status = response.status;
  error.path = path;
  return error;
}

/**
 * POST, PATCH, PUT or DELETE with a JSON body. Returns the answer, or null for 204. Joining Wi-Fi
 * and signing in to Proton take longer than other calls, so they pass a longer `timeout`.
 */
export async function send(method, path, body, fetcher = fetch, timeout = TIMEOUT_MS) {
  const response = await fetcher(path, {
    method,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout)
  });
  if (!response.ok) throw await failure(path, response);
  return response.status === 204 ? null : response.json();
}

const personPath = (id) => `/api/people/${encodeURIComponent(id)}`;
const sourcePath = (id) => `/api/sources/${encodeURIComponent(id)}`;

export const getAccounts = (fetcher) => getJSON('/api/accounts', fetcher);

/** Show or hide a person's events. Saved on the server, so it survives a reboot. */
export const setPersonVisible = (id, visible, fetcher) => send('PATCH', personPath(id), { visible }, fetcher);

/** Add a person: { name, color }. */
export const addPerson = (person, fetcher) => send('POST', '/api/people', person, fetcher);

/** Change a person: name, color, avatar or sort_order. */
export const updatePerson = (id, changes, fetcher) => send('PATCH', personPath(id), changes, fetcher);

/** Remove a person. Their calendars stay, with no one assigned. */
export const removePerson = (id, fetcher) => send('DELETE', personPath(id), undefined, fetcher);

/** Add a share link: { name, url, person_id }. The server syncs it right away. */
export const addShareLink = (source, fetcher) => send('POST', '/api/sources', source, fetcher);

/** Change a calendar: name, person_id, color_override, enabled, writable, or a new url. */
export const updateSource = (id, changes, fetcher) => send('PATCH', sourcePath(id), changes, fetcher);

/** Remove a calendar and its events from openCal. */
export const removeSource = (id, fetcher) => send('DELETE', sourcePath(id), undefined, fetcher);

/** Wake the sync loop so every calendar is checked now. */
export const syncNow = (fetcher) => send('POST', '/api/sync', {}, fetcher);

/** Replace the settings. Send them all, since PUT replaces. */
export const saveSettings = (settings, fetcher) => send('PUT', '/api/settings', settings, fetcher);

// ---------- device: Wi-Fi and USB sticks (docs/api.md, Device)

// nmcli waits up to 40 seconds for a network, and Proton's sign-in can be slow too.
const SLOW_MS = 60_000;

/** `{wifi, connected, network, internet, clock_synced}`. */
export const getNetwork = (fetcher) => getJSON('/api/network', fetcher);

// Location (docs/api.md). The lookup asks ipapi.co and can take up to 5 s, so it waits longer.
const LOCATE_TIMEOUT_MS = 15_000;
export const searchPlaces = (q, fetcher) => getJSON(`/api/places?q=${encodeURIComponent(q)}`, fetcher);
export const getPlace = (id, fetcher) => getJSON(`/api/places/${encodeURIComponent(id)}`, fetcher);
export const getLocation = (fetcher) => getJSON('/api/location', fetcher);
export const putLocation = (body, fetcher) =>
  send('PUT', '/api/location', body, fetcher, body?.auto ? LOCATE_TIMEOUT_MS : undefined);
export const locateNow = (fetcher) => send('POST', '/api/location/auto', undefined, fetcher, LOCATE_TIMEOUT_MS);

/** Networks nearby, the one in use first: `[{ssid, bars, secure, connected}]`. */
// A scan can first switch the wall's radio on and wait for it (backend/opencal/network.py), so it
// gets as long as the wall gives nmcli. A failed scan keeps the wall's own words.
const SCAN_TIMEOUT_MS = 45_000;

export async function getWifiNetworks(fetcher = fetch) {
  const path = '/api/wifi/networks';
  const response = await fetcher(path, {
    headers: { Accept: 'application/json' },
    signal: AbortSignal.timeout(SCAN_TIMEOUT_MS)
  });
  if (!response.ok) throw await failure(path, response, 'openCal couldn’t look for networks. Try again.');
  return response.json();
}

/** Join a network. The password is sent once and never comes back. */
export const connectWifi = (ssid, password, hidden = false, fetcher) =>
  send('POST', '/api/wifi/connect', { ssid, password: password || null, hidden }, fetcher, SLOW_MS);

/** Forget the network in use. */
export const forgetWifi = (fetcher) => send('DELETE', '/api/wifi', undefined, fetcher);

/** `{plugged_in, files: [{id, name, size, modified, too_big}]}`. */
export const getUsbFiles = (fetcher) => getJSON('/api/usb/files', fetcher);

/** `{name, events, first, last}` for one file, or an error with the server's words. */
export async function getUsbFile(id, fetcher = fetch) {
  const path = `/api/usb/files/${encodeURIComponent(id)}`;
  const response = await fetcher(path, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!response.ok) throw await failure(path, response);
  return response.json();
}

/** Copy a file from the stick into a new calendar: `{file_id, name, person_id}`. */
export const importUsbFile = (body, fetcher) => send('POST', '/api/sources/import/usb', body, fetcher, SLOW_MS);

// ---------- Proton sign-in (docs/api.md, Admin)

/** Start a sign-in. Answers `{state, attempt_id, account_id, verify_url}`. */
export const protonConnect = (username, password, fetcher) =>
  send('POST', '/api/accounts/proton/connect', { username, password }, fetcher, SLOW_MS);

/** Send the 2FA code for a pending sign-in. */
export const protonTwoFactor = (attemptId, code, fetcher) =>
  send('POST', `/api/accounts/proton/connect/${encodeURIComponent(attemptId)}/2fa`, { code }, fetcher, SLOW_MS);

/** Say the human check is done, so the backend signs in again. */
export const protonVerified = (attemptId, fetcher) =>
  send('POST', `/api/accounts/proton/connect/${encodeURIComponent(attemptId)}/verify`, {}, fetcher, SLOW_MS);

// ---------- iCloud sign-in

/** Sign in to iCloud with an app-specific password. Answers `{state, account_id}`, or 401. */
export const icloudConnect = (appleId, appPassword, fetcher) =>
  send('POST', '/api/accounts/icloud/connect', { apple_id: appleId, app_password: appPassword }, fetcher, SLOW_MS);

/** The calendars a signed in account can see: `[{id, name, color, can_write}]`. */
export async function getAccountCalendars(accountId, fetcher = fetch) {
  const path = `/api/accounts/${encodeURIComponent(accountId)}/calendars`;
  const response = await fetcher(path, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(SLOW_MS) });
  if (!response.ok) throw await failure(path, response);
  return response.json();
}

/** Add one calendar from a signed-in account: `{account_id, calendar_id, person_id, name, writable}`. */
export const addAccountCalendar = (body, fetcher) => send('POST', '/api/sources', body, fetcher, SLOW_MS);

// "2026-11-29T08:00:00Z": the UTC time of a local midnight, without milliseconds.
const utc = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');

/** Search what sync stored: `{day, span, events}` (docs/api.md). */
export const searchEvents = (q, fetcher) => getJSON(`/api/events/search?q=${encodeURIComponent(q)}`, fetcher);

// Writes go to the calendar service before they answer, so they get the longer wait.
const eventPath = (id) => `/api/events/${encodeURIComponent(id)}`;

/** Add an event: `{source_id, title, start, end, all_day, location, description}`. */
export const addEvent = (body, fetcher) => send('POST', '/api/events', body, fetcher, SLOW_MS);

/** Change an event. `scope` in the body is `this` or `series` for a repeating event. */
export const updateEvent = (id, body, fetcher) => send('PATCH', eventPath(id), body, fetcher, SLOW_MS);

/** Delete an event, or every repeat with `scope` `series`. */
export const deleteEvent = (id, scope, fetcher) =>
  send('DELETE', `${eventPath(id)}?scope=${encodeURIComponent(scope)}`, undefined, fetcher, SLOW_MS);

/** Events in [start, end), two Dates. The server allows at most 62 days. */
export function getEvents(start, end, fetcher) {
  const query = new URLSearchParams({ start: utc(start), end: utc(end) });
  return getJSON(`/api/events?${query}`, fetcher);
}

// Runs task now and then every `ms`, never two at once. Returns a stop function.
export function poll(task, ms) {
  let timer = null;
  let stopped = false;
  async function tick() {
    try {
      await task();
    } catch {
      // The task shows its own failure. Keep polling so the screen recovers.
    }
    if (!stopped) timer = setTimeout(tick, ms);
  }
  tick();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
