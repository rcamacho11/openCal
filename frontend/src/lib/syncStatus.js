// What the header says about sync: a dot color and plain words (docs/ui-ux.md, States).
// Offline wins over everything, since every calendar fails with it. Then syncing,
// then a calendar that could not be reached, then a late sync, then synced.

import { shortTime } from './clock.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

// Late after three missed checks, and never sooner than 15 minutes.
export function lateAfterMs(refreshMinutes = 5) {
  return Math.max(3 * refreshMinutes, 15) * MINUTE;
}

// 'just now', '2 min ago', '1 hour ago', '3 days ago'
export function ago(ms) {
  if (ms < MINUTE) return 'just now';
  if (ms < HOUR) return `${Math.floor(ms / MINUTE)} min ago`;
  if (ms < DAY) return plural(Math.floor(ms / HOUR), 'hour') + ' ago';
  return plural(Math.floor(ms / DAY), 'day') + ' ago';
}

function plural(n, word) {
  return `${n} ${word}${n === 1 ? '' : 's'}`;
}

/**
 * online: the last /api/status call answered.
 * status: the last answer that came back, { syncing, last_sync }, or null.
 * sources: from /api/sources, or [] when not known yet.
 * Returns { tone, words, chevron }, where tone is success, muted, warning or error.
 */
export function syncStatus({ online, status, sources = [], refreshMinutes = 5, now = new Date() }) {
  const last = status?.last_sync ? new Date(status.last_sync) : null;

  if (!online) {
    const words = last ? `Offline. Showing events from ${shortTime(last)}` : 'Offline';
    return { tone: 'warning', words, chevron: false };
  }
  if (!status || status.syncing || !last) {
    return { tone: 'muted', words: 'Syncing…', chevron: false };
  }

  const failing = sources.filter((s) => s.enabled && s.last_error);
  if (failing.length === 1) {
    return { tone: 'error', words: `Could not reach ${failing[0].name}`, chevron: true };
  }
  if (failing.length > 1) {
    return { tone: 'error', words: `Could not reach ${failing.length} calendars`, chevron: true };
  }

  const age = Math.max(0, now - last);
  if (age > lateAfterMs(refreshMinutes)) {
    return { tone: 'warning', words: `Last sync ${ago(age)}`, chevron: false };
  }
  return { tone: 'success', words: `Synced ${ago(age)}`, chevron: false };
}

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Waits for the sync that Sync now asked for to finish. POST /api/sync only wakes the sync,
 * so this asks for the status until a run has ended after `before`, the last_sync seen at the tap.
 * check(): resolves to the status { syncing, last_sync }. Returns true when a run finished,
 * false when it took longer than limitMs.
 */
export async function waitForSync({ before, check, everyMs = 1000, limitMs = 120_000, wait = pause }) {
  for (let waited = 0; waited <= limitMs; waited += everyMs) {
    const status = await check().catch(() => null);
    if (status && !status.syncing && status.last_sync && status.last_sync !== before) return true;
    await wait(everyMs);
  }
  return false;
}
