import { describe, expect, it } from 'vitest';
import { failure, failureKind, needsWifiSetup, offline, settingsLead, steps, waitUntil, wifiHint, wifiName } from './wifi.js';

const none = { wifi: true, connected: null, network: null, internet: false, clock_synced: false };
const onWifi = { wifi: true, connected: 'wifi', network: 'Park home', internet: true, clock_synced: true };
const cable = { wifi: true, connected: 'ethernet', network: null, internet: true, clock_synced: true };
const devMachine = { wifi: false, connected: null, network: null, internet: null, clock_synced: true };

describe('needsWifiSetup', () => {
  const first = { sourcesKnown: true, sources: [], skipped: false };

  it('opens on first run with no network', () => {
    expect(needsWifiSetup({ ...first, network: none })).toBe(true);
  });

  it('skips itself with a cable, with Wi-Fi, or on a dev machine', () => {
    expect(needsWifiSetup({ ...first, network: cable })).toBe(false);
    expect(needsWifiSetup({ ...first, network: onWifi })).toBe(false);
    expect(needsWifiSetup({ ...first, network: devMachine })).toBe(false);
  });

  it('never covers a wall that already has calendars, or after Skip for now', () => {
    expect(needsWifiSetup({ ...first, sources: [{ id: 1 }], network: none })).toBe(false);
    expect(needsWifiSetup({ ...first, skipped: true, network: none })).toBe(false);
  });

  it('waits until both answers are in', () => {
    expect(needsWifiSetup({ ...first, sourcesKnown: false, network: none })).toBe(false);
    expect(needsWifiSetup({ ...first, network: null })).toBe(false);
  });

  it('offline means no cable and no Wi-Fi on a device that can set it up', () => {
    expect(offline(none)).toBe(true);
    expect(offline(devMachine)).toBe(false);
  });
});

describe('steps', () => {
  it('walks join, internet and the clock', () => {
    expect(steps('join', 'Park home').map((s) => s.state)).toEqual(['active', 'waiting', 'waiting']);
    const internet = steps('internet', 'Park home');
    expect(internet.map((s) => s.state)).toEqual(['done', 'active', 'waiting']);
    expect(internet[0].words).toBe('Joined Park home');
    expect(steps('done', 'Park home').map((s) => s.state)).toEqual(['done', 'done', 'done']);
  });

  it('marks the step that failed and leaves the rest waiting', () => {
    const wrong = steps('join', 'Park home', failure('password'));
    expect(wrong.map((s) => s.state)).toEqual(['failed', 'waiting', 'waiting']);
    expect(wrong[0].words).toBe('Password didn’t work');
    expect(steps('internet', 'Park home', failure('internet')).map((s) => s.state)).toEqual(['done', 'failed', 'waiting']);
  });
});

describe('failures', () => {
  it('reads the connect error', () => {
    expect(failureKind({ status: 401 })).toBe('password');
    expect(failureKind({ status: 404 })).toBe('gone');
    expect(failureKind({ status: 502 })).toBe('join');
    expect(failureKind(new Error('timed out'))).toBe('join');
  });

  it('offers to type the password again only when it was wrong', () => {
    expect(failure('password').retry).toBe('Type the password again');
    expect(failure('gone').retry).toBeNull();
    expect(failure('internet').retry).toBe('Try again');
  });
});

describe('waitUntil', () => {
  function fakeTime() {
    let now = 0;
    return { clock: () => now, sleep: async (ms) => void (now += ms) };
  }

  it('resolves true once the check passes', async () => {
    let calls = 0;
    const answers = [none, none, onWifi];
    const ok = await waitUntil(async () => answers[calls++], (n) => n.internet, 30_000, fakeTime());
    expect(ok).toBe(true);
    expect(calls).toBe(3);
  });

  it('gives up when time runs out, and keeps going past a failed check', async () => {
    let calls = 0;
    const check = async () => {
      calls++;
      if (calls === 1) throw new Error('offline');
      return none;
    };
    expect(await waitUntil(check, (n) => n.internet, 5_000, fakeTime())).toBe(false);
    expect(calls).toBe(6);
  });
});

describe('device words', () => {
  it('says how the wall is connected', () => {
    expect(wifiName(onWifi)).toBe('Park home');
    expect(wifiName(cable)).toBe('Network cable');
    expect(wifiName(none)).toBe('Not connected');
    expect(wifiHint(onWifi)).toBe('Connected. Calendars need it to stay up to date.');
    expect(wifiHint(none)).toBe('Not connected. Calendars can’t update until it is.');
    expect(settingsLead(onWifi)).toBe(
      'openCal is on Park home. Pick another network to switch. Your calendars stay on screen while it changes.'
    );
  });
});

// Issue #84: the installer's core says why a password check failed with a kind, not a status.
describe('failureKind from the installer', () => {
  it('reads the core’s kinds', () => {
    expect(failureKind({ kind: 'wrong_password' })).toBe('password');
    expect(failureKind({ kind: 'network_gone' })).toBe('gone');
    expect(failureKind({ kind: 'not_back' })).toBe('back');
    expect(failureKind({ kind: 'failed' })).toBe('join');
  });
});

// Issue #84: after the check the computer can be left off its own Wi-Fi, and then signing in to
// Proton fails. The screen says to reconnect first.
describe('a computer that didn’t get back on its Wi-Fi', () => {
  it('says to reconnect it before going on', () => {
    const f = failure('back');
    expect(f.step).toBe('join');
    expect(f.lead).toMatch(/reconnect/i);
    expect(f.retry).toBe('Try again');
  });
});
