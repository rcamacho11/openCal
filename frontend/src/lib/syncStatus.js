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
