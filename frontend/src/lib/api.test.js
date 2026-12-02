import { afterEach, describe, expect, it, vi } from 'vitest';
import { getEvents, getJSON, poll, setPersonVisible } from './api.js';

describe('getJSON', () => {
  it('returns the body', async () => {
    const fetcher = async () => ({ ok: true, json: async () => ({ syncing: false }) });
    await expect(getJSON('/api/status', fetcher)).resolves.toEqual({ syncing: false });
  });

  it('throws on an error answer, like the dev proxy gives when the backend is down', async () => {
    const fetcher = async () => ({ ok: false, status: 502 });
    await expect(getJSON('/api/status', fetcher)).rejects.toThrow('502');
  });

  it('throws when nothing answers', async () => {
    const fetcher = async () => {
      throw new TypeError('Failed to fetch');
    };
    await expect(getJSON('/api/status', fetcher)).rejects.toThrow();
  });
});

describe('getEvents', () => {
  it('asks for the range in UTC without milliseconds', async () => {
    let asked;
    const fetcher = async (path) => {
      asked = path;
      return { ok: true, json: async () => [] };
    };
    await getEvents(new Date(Date.UTC(2026, 10, 29, 8)), new Date(Date.UTC(2026, 11, 6, 8)), fetcher);
    const query = new URLSearchParams(asked.split('?')[1]);
    expect(asked.startsWith('/api/events?')).toBe(true);
    expect(query.get('start')).toBe('2026-11-29T08:00:00Z');
    expect(query.get('end')).toBe('2026-12-06T08:00:00Z');
  });
});

describe('setPersonVisible', () => {
  it('sends only visible in a PATCH to that person', async () => {
    let asked;
    const fetcher = async (path, options) => {
      asked = { path, options };
      return { ok: true, json: async () => ({ id: 2, visible: false }) };
    };
    await expect(setPersonVisible(2, false, fetcher)).resolves.toEqual({ id: 2, visible: false });
    expect(asked.path).toBe('/api/people/2');
    expect(asked.options.method).toBe('PATCH');
    expect(JSON.parse(asked.options.body)).toEqual({ visible: false });
  });

  it('throws when the server refuses, so the bubble can go back', async () => {
    const fetcher = async () => ({ ok: false, status: 404 });
    await expect(setPersonVisible(9, true, fetcher)).rejects.toThrow('404');
  });
});

describe('poll', () => {
  afterEach(() => vi.useRealTimers());

  it('runs now, then on every interval, and keeps going after a failure', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const stop = poll(async () => {
      calls += 1;
      if (calls === 2) throw new Error('offline');
    }, 30_000);
    await vi.advanceTimersByTimeAsync(0);
    expect(calls).toBe(1);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(calls).toBe(2);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(calls).toBe(3);
    stop();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(calls).toBe(3);
  });
});
