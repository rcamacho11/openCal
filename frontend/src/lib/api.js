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

/** Show or hide a person's events. Saved on the server, so it survives a reboot. */
export async function setPersonVisible(id, visible, fetcher = fetch) {
  const path = `/api/people/${encodeURIComponent(id)}`;
  const response = await fetcher(path, {
    method: 'PATCH',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    body: JSON.stringify({ visible }),
    signal: AbortSignal.timeout(TIMEOUT_MS)
  });
  if (!response.ok) throw new Error(`${path} answered ${response.status}`);
  return response.json();
}

// "2026-11-29T08:00:00Z": the UTC time of a local midnight, without milliseconds.
const utc = (date) => date.toISOString().replace(/\.\d{3}Z$/, 'Z');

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
