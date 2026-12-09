import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addEvent,
  addPerson,
  addShareLink,
  deleteEvent,
  getEvents,
  getJSON,
  getPlace,
  getWifiNetworks,
  locateNow,
  putLocation,
  searchPlaces,
  poll,
  removePerson,
  removeSource,
  saveSettings,
  send,
  setPersonVisible,
  syncNow,
  updateEvent,
  updatePerson,
  updateSource
} from './api.js';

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

// Issue #84: a scan that couldn't run came back as "/api/wifi/networks answered 503", so the
// screen showed its own vague words instead of the wall's, and gave up after 10 seconds while
// the wall was still switching its radio on.
describe('getWifiNetworks', () => {
  it('returns the networks', async () => {
    const fetcher = async () => ({ ok: true, json: async () => [{ ssid: 'Park home' }] });
    await expect(getWifiNetworks(fetcher)).resolves.toEqual([{ ssid: 'Park home' }]);
  });

  it('passes on the wall’s own words when the scan fails', async () => {
    const detail = 'Wi-Fi is switched off on openCal and couldn’t be turned on.';
    const fetcher = async () => ({ ok: false, status: 503, json: async () => ({ detail }) });
    const error = await getWifiNetworks(fetcher).catch((e) => e);
    expect(error.message).toBe(detail);
    expect(error.status).toBe(503);
  });

  it('waits longer than other reads, since a scan can switch the radio on first', async () => {
    const fetcher = vi.fn(async () => ({ ok: true, json: async () => [] }));
    const timeout = vi.spyOn(AbortSignal, 'timeout');
    await getWifiNetworks(fetcher);
    expect(timeout.mock.calls.at(-1)[0]).toBeGreaterThanOrEqual(45_000);
    timeout.mockRestore();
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
    const fetcher = async () => ({ ok: false, status: 404, json: async () => ({ detail: 'Person not found' }) });
    await expect(setPersonVisible(9, true, fetcher)).rejects.toMatchObject({ status: 404 });
  });
});

describe('send', () => {
  // Records what was sent and answers with `answer`.
  function recorder(answer = { ok: true, status: 200, json: async () => ({}) }) {
    const calls = [];
    const fetcher = async (path, options) => {
      calls.push({ path, method: options.method, body: options.body && JSON.parse(options.body) });
      return answer;
    };
    return { calls, fetcher };
  }

  it('returns null for 204', async () => {
    const { fetcher } = recorder({ ok: true, status: 204 });
    await expect(send('DELETE', '/api/people/1', undefined, fetcher)).resolves.toBe(null);
  });

  it("shows the server's words when it sends some", async () => {
    const { fetcher } = recorder({ ok: false, status: 422, json: async () => ({ detail: 'That link is not a calendar' }) });
    await expect(send('POST', '/api/sources', {}, fetcher)).rejects.toThrow('That link is not a calendar');
  });

  it('uses plain words when the answer has none, or a list of field errors', async () => {
    const noBody = recorder({ ok: false, status: 502, json: async () => { throw new SyntaxError('not JSON'); } });
    await expect(send('POST', '/api/sync', {}, noBody.fetcher)).rejects.toThrow('openCal could not save that. Try again.');
    const list = recorder({ ok: false, status: 422, json: async () => ({ detail: [{ loc: ['body', 'url'] }] }) });
    await expect(send('POST', '/api/sources', {}, list.fetcher)).rejects.toThrow('openCal could not save that. Try again.');
  });

  it('sends each settings change to the right place', async () => {
    const { calls, fetcher } = recorder();
    await addPerson({ name: 'Leo', color: 'green' }, fetcher);
    await updatePerson(3, { sort_order: 1 }, fetcher);
    await removePerson(3, fetcher);
    await addShareLink({ name: 'Soccer club', url: 'https://example.com/a.ics', person_id: 1 }, fetcher);
    await updateSource(7, { enabled: false }, fetcher);
    await removeSource(7, fetcher);
    await syncNow(fetcher);
    await saveSettings({ week_start: 1 }, fetcher);
    expect(calls.map((c) => `${c.method} ${c.path}`)).toEqual([
      'POST /api/people',
      'PATCH /api/people/3',
      'DELETE /api/people/3',
      'POST /api/sources',
      'PATCH /api/sources/7',
      'DELETE /api/sources/7',
      'POST /api/sync',
      'PUT /api/settings'
    ]);
    expect(calls[0].body).toEqual({ name: 'Leo', color: 'green' });
    expect(calls[2].body).toBe(undefined);
    expect(calls[3].body.person_id).toBe(1);
  });

  it("never puts the server's error into a message when it isn't words", async () => {
    // A share link must never come back on screen, even from a badly made error.
    const { fetcher } = recorder({
      ok: false,
      status: 422,
      json: async () => ({ detail: [{ input: 'https://calendar.proton.me/secret' }] })
    });
    const error = await addShareLink({ url: 'https://calendar.proton.me/secret' }, fetcher).catch((e) => e);
    expect(error.message).not.toContain('secret');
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

describe('event writes', () => {
  const recorder = () => {
    const calls = [];
    const fetcher = async (path, init) => {
      calls.push({ path, method: init.method, body: init.body && JSON.parse(init.body) });
      return { ok: true, status: init.method === 'DELETE' ? 204 : 200, json: async () => ({ saved: true }) };
    };
    return { calls, fetcher };
  };

  it('adds, changes and deletes with the scope', async () => {
    const { calls, fetcher } = recorder();
    await addEvent({ source_id: 3, title: 'Pizza night' }, fetcher);
    await updateEvent(9, { title: 'Soccer', scope: 'series' }, fetcher);
    await expect(deleteEvent(9, 'this', fetcher)).resolves.toBeNull();
    expect(calls).toEqual([
      { path: '/api/events', method: 'POST', body: { source_id: 3, title: 'Pizza night' } },
      { path: '/api/events/9', method: 'PATCH', body: { title: 'Soccer', scope: 'series' } },
      { path: '/api/events/9?scope=this', method: 'DELETE', body: undefined }
    ]);
  });

  it('throws the server words and status when the service refuses', async () => {
    const fetcher = async () => ({ ok: false, status: 502, json: async () => ({ detail: 'Could not save the change.' }) });
    await expect(addEvent({}, fetcher)).rejects.toMatchObject({ status: 502, message: 'Could not save the change.' });
  });
});

describe('location', () => {
  const recorder = () => {
    const calls = [];
    const fetcher = async (path, init = {}) => {
      calls.push({ path, method: init.method ?? 'GET', body: init.body && JSON.parse(init.body) });
      return { ok: true, status: 200, json: async () => ({ place: null }) };
    };
    return { calls, fetcher };
  };

  it('searches, opens a town, saves and looks up', async () => {
    const { calls, fetcher } = recorder();
    await searchPlaces('são paulo, br', fetcher);
    await getPlace(5746545, fetcher);
    await putLocation({ place_id: 5746545 }, fetcher);
    await putLocation({ auto: true }, fetcher);
    await locateNow(fetcher);
    expect(calls).toEqual([
      { path: '/api/places?q=s%C3%A3o%20paulo%2C%20br', method: 'GET', body: undefined },
      { path: '/api/places/5746545', method: 'GET', body: undefined },
      { path: '/api/location', method: 'PUT', body: { place_id: 5746545 } },
      { path: '/api/location', method: 'PUT', body: { auto: true } },
      { path: '/api/location/auto', method: 'POST', body: undefined }
    ]);
  });

  it('throws the server words when the lookup fails', async () => {
    const detail = 'Couldn’t find your location from the internet. Type your town instead.';
    const fetcher = async () => ({ ok: false, status: 502, json: async () => ({ detail }) });
    await expect(locateNow(fetcher)).rejects.toMatchObject({ status: 502, message: detail });
  });
});
