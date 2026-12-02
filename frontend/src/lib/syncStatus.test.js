import { describe, expect, it } from 'vitest';
import { ago, lateAfterMs, syncStatus, waitForSync } from './syncStatus.js';

process.env.TZ = 'America/New_York';

const NOW = new Date('2026-12-01T14:41:00Z'); // 9:41 AM in New York
const minutesBefore = (n) => new Date(NOW - n * 60_000).toISOString();
const synced = (minutes) => ({ syncing: false, last_sync: minutesBefore(minutes), sync_version: 3 });

describe('ago', () => {
  it('reads like the design', () => {
    expect(ago(20_000)).toBe('just now');
    expect(ago(2 * 60_000)).toBe('2 min ago');
    expect(ago(60 * 60_000)).toBe('1 hour ago');
    expect(ago(3 * 60 * 60_000 + 59 * 60_000)).toBe('3 hours ago');
    expect(ago(24 * 60 * 60_000)).toBe('1 day ago');
    expect(ago(50 * 60 * 60_000)).toBe('2 days ago');
  });
});

describe('lateAfterMs', () => {
  it('is three checks, at least 15 minutes', () => {
    expect(lateAfterMs(1)).toBe(15 * 60_000);
    expect(lateAfterMs(5)).toBe(15 * 60_000);
    expect(lateAfterMs(60)).toBe(180 * 60_000);
  });
});

describe('syncStatus', () => {
  const base = { online: true, now: NOW, refreshMinutes: 5 };

  it('says synced with the age', () => {
    expect(syncStatus({ ...base, status: synced(2) })).toEqual({ tone: 'success', words: 'Synced 2 min ago', chevron: false });
  });

  it('says syncing while a sync runs, and before the first answer', () => {
    expect(syncStatus({ ...base, status: { ...synced(2), syncing: true } }).words).toBe('Syncing…');
    expect(syncStatus({ ...base, status: null })).toEqual({ tone: 'muted', words: 'Syncing…', chevron: false });
    expect(syncStatus({ ...base, status: { syncing: false, last_sync: null } }).tone).toBe('muted');
  });

  it('says late after three missed checks', () => {
    expect(syncStatus({ ...base, status: synced(15) }).tone).toBe('success');
    expect(syncStatus({ ...base, status: synced(180) })).toEqual({ tone: 'warning', words: 'Last sync 3 hours ago', chevron: false });
    expect(syncStatus({ ...base, refreshMinutes: 60, status: synced(90) }).tone).toBe('success');
  });

  it('names the one calendar it could not reach', () => {
    const sources = [
      { name: 'Soccer club', enabled: true, last_error: 'timed out' },
      { name: 'Work', enabled: true, last_error: null },
      { name: 'Old', enabled: false, last_error: 'gone' }
    ];
    expect(syncStatus({ ...base, status: synced(2), sources })).toEqual({ tone: 'error', words: 'Could not reach Soccer club', chevron: true });
  });

  it('counts several calendars it could not reach', () => {
    const sources = [
      { name: 'A', enabled: true, last_error: 'x' },
      { name: 'B', enabled: true, last_error: 'y' }
    ];
    expect(syncStatus({ ...base, status: synced(2), sources }).words).toBe('Could not reach 2 calendars');
  });

  it('says offline over every other problem, with the time of the events shown', () => {
    const sources = [{ name: 'A', enabled: true, last_error: 'x' }];
    const status = { syncing: true, last_sync: '2026-12-01T14:12:00Z' };
    expect(syncStatus({ ...base, online: false, status, sources })).toEqual({
      tone: 'warning',
      words: 'Offline. Showing events from 9:12 AM',
      chevron: false
    });
  });

  it('says only offline when it never heard from the server', () => {
    expect(syncStatus({ ...base, online: false, status: null }).words).toBe('Offline');
  });
});

describe('waitForSync', () => {
  const answers = (...list) => {
    let i = 0;
    return async () => list[Math.min(i++, list.length - 1)];
  };
  const wait = async () => {};
  const before = minutesBefore(5);

  it('waits while the sync runs, then says it finished', async () => {
    const check = answers({ syncing: false, last_sync: before }, { syncing: true, last_sync: before }, { syncing: false, last_sync: minutesBefore(0) });
    await expect(waitForSync({ before, check, wait })).resolves.toBe(true);
  });

  it('keeps asking when one status call fails', async () => {
    let i = 0;
    const check = async () => {
      if (i++ === 0) throw new Error('offline');
      return { syncing: false, last_sync: minutesBefore(0) };
    };
    await expect(waitForSync({ before, check, wait })).resolves.toBe(true);
  });

  it('gives up after the limit', async () => {
    const check = answers({ syncing: true, last_sync: before });
    await expect(waitForSync({ before, check, wait, everyMs: 1000, limitMs: 3000 })).resolves.toBe(false);
  });

  it('counts a first ever sync', async () => {
    const check = answers({ syncing: false, last_sync: minutesBefore(0) });
    await expect(waitForSync({ before: null, check, wait })).resolves.toBe(true);
  });
});
