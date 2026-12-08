// @vitest-environment happy-dom
// UI tests: the installer's real screens, mounted and clicked through, with a fake Rust core and
// a fake sign-in helper standing in for Tauri and the backend.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushSync, mount, unmount } from 'svelte';
import Installer from './Installer.svelte';
import { installerFetch } from '../lib/installer.js';

const CARDS = [
  { id: 'disk4', name: 'SanDisk Ultra', size: 31_914_983_424, reader: 'in a USB card reader', too_small: false },
  { id: 'disk5', name: 'Kingston', size: 3_965_190_144, reader: 'in a USB card reader', too_small: true }
];
const NETWORKS = [
  { ssid: 'Park home', bars: 4, secure: true, connected: false },
  { ssid: 'Library guest', bars: 1, secure: false, connected: false }
];

function fakeCore(overrides = {}) {
  let progress = null;
  const core = {
    latestRelease: vi.fn(async () => ({ version: '1.2.0', size: 1_134_000_000 })),
    pickImage: vi.fn(async () => ({ path: '/Users/a/opencal-1.1.0.img.xz', name: 'opencal-1.1.0.img.xz' })),
    listCards: vi.fn(async () => CARDS),
    scanWifi: vi.fn(async () => NETWORKS),
    setWifi: vi.fn(async () => null),
    clearWifi: vi.fn(async () => null),
    helper: vi.fn(async () => ({ base: 'http://127.0.0.1:5001' })),
    write: vi.fn(async () => {
      progress({ phase: 'download', done: 1, total: 2 });
      progress({ phase: 'write', done: 62, total: 100 });
      progress({ phase: 'setup', done: 0, total: 0 });
    }),
    cancel: vi.fn(async () => null),
    onProgress: vi.fn((handler) => {
      progress = handler;
      return () => {};
    }),
    emit: (p) => progress(p),
    ...overrides
  };
  return core;
}

// The sign-in helper: an empty household until a test adds to it.
function fakeHelper(state = { people: [], sources: [] }) {
  return vi.fn(async (url) => {
    const path = new URL(url).pathname;
    const body = { '/api/people': state.people, '/api/sources': state.sources, '/api/accounts': [] }[path];
    return body === undefined
      ? new Response(JSON.stringify({ detail: 'Not here' }), { status: 404 })
      : new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } });
  });
}

let app;
let target;
const realFetch = globalThis.fetch;

async function settle() {
  for (let i = 0; i < 10; i++) {
    await new Promise((r) => setTimeout(r, 0));
    flushSync();
  }
}

function start(core, helper = fakeHelper()) {
  globalThis.fetch = installerFetch({ helperBase: 'http://127.0.0.1:5001', bridge: core, realFetch: helper });
  app = mount(Installer, { target, props: { bridge: core, patchFetch: false } });
  return settle();
}

const text = () => target.textContent.replace(/\s+/g, ' ');
const heading = () => target.querySelector('h1')?.textContent;
function button(words) {
  const found = [...target.querySelectorAll('button')].find(
    (b) => b.textContent.trim() === words || b.getAttribute('aria-label') === words || b.textContent.includes(words)
  );
  if (!found) throw new Error(`No button "${words}" in: ${text()}`);
  return found;
}
async function click(words) {
  button(words).click();
  await settle();
}
async function type(selector, value) {
  const input = target.querySelector(selector);
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await settle();
}

beforeEach(() => {
  target = document.createElement('div');
  document.body.appendChild(target);
});

afterEach(() => {
  if (app) unmount(app);
  app = null;
  target.remove();
  globalThis.fetch = realFetch;
});

describe('the whole way through', () => {
  it('makes a card with Wi-Fi, from welcome to done', async () => {
    const core = fakeCore();
    await start(core);

    // 1. Welcome: the newest release is found and chosen.
    expect(heading()).toBe('Make an openCal SD card');
    expect(text()).toContain('Step 1 of 5');
    expect(text()).toContain('Version 1.2.0, downloaded while the card is written (1.1 GB).');
    await click('Next');

    // 2. Choose card: the only usable card is chosen, the small one can't be.
    expect(heading()).toBe('Choose your SD card');
    expect(text()).toContain('Step 2 of 5');
    expect(text()).toContain('32 GB, in a USB card reader');
    expect(text()).toContain('Too small. openCal needs 8 GB or more.');
    expect(button('Kingston').disabled).toBe(true);
    expect(button('SanDisk Ultra').getAttribute('aria-pressed')).toBe('true');
    await click('Next');

    // 3. Wi-Fi: the wall's own screen, with networks from this computer's scan.
    expect(heading()).toBe('Connect to Wi-Fi');
    expect(core.scanWifi).toHaveBeenCalled();
    await click('Park home');
    expect(heading()).toBe('Password for Park home');
    await type('#wifi-password', 'sunflower42');
    target.querySelector('form').dispatchEvent(new Event('submit', { bubbles: true, cancelable: true }));
    await settle();
    expect(core.setWifi).toHaveBeenCalledWith('Park home', 'sunflower42', false);
    // Saved for the card, never tried here, and not left in the page.
    expect(text()).not.toContain('Connecting to');
    expect(target.innerHTML).not.toContain('sunflower42');

    // 4. Calendars: the wall's own sign-in screen, talking to the helper.
    expect(core.helper).toHaveBeenCalledTimes(1);
    expect(heading()).toBe('Which calendar do you use?');
    await click('Close');

    // 5. Erase: what will be written.
    expect(heading()).toBe('Erase this card?');
    expect(text()).toContain('Step 5 of 5');
    expect(text()).toContain('Everything on SanDisk Ultra (32 GB) will be deleted');
    expect(text()).toContain('Park home');
    expect(text()).toContain('None, add them on the wall');
    await click('Erase and write');

    expect(core.write).toHaveBeenCalledWith('disk4', { kind: 'release', version: '1.2.0' });
    expect(heading()).toBe('Your card is ready');
    expect(text()).toContain('Put the card in the Raspberry Pi.');
  });

  it('skips Wi-Fi and forgets any network chosen before', async () => {
    const core = fakeCore();
    await start(core);
    await click('Next');
    await click('Next');
    await click('Skip for now');
    expect(core.clearWifi).toHaveBeenCalled();
    await click('Close');
    expect(text()).toContain('Set up on the wall');
  });

  it('shows the calendars signed in on the erase screen', async () => {
    const core = fakeCore();
    const helper = fakeHelper({
      people: [{ id: 1, name: 'Alex', color: 'blue' }],
      sources: [{ id: 1, person_id: 1, source_label: 'Proton', name: 'Personal' }]
    });
    await start(core, helper);
    await click('Next');
    await click('Next');
    await click('Skip for now');
    await click('Close');
    expect(text()).toContain('Alex (Proton)');
  });
});

describe('while writing', () => {
  it('shows each step and the time left', async () => {
    let finish;
    const core = fakeCore({ write: vi.fn(() => new Promise((r) => (finish = r))) });
    await start(core);
    await click('Next');
    await click('Next');
    await click('Skip for now');
    await click('Close');
    await click('Erase and write');

    expect(heading()).toBe('Writing openCal to your card');
    core.emit({ phase: 'write', done: 50, total: 100 });
    await settle();
    const steps = [...target.querySelectorAll('li.step')].map((li) => ['done', 'active', 'next', 'failed'].find((c) => li.classList.contains(c)));
    expect(steps).toEqual(['done', 'active', 'next', 'next']);
    expect(target.querySelector('[role=progressbar]').getAttribute('aria-valuenow')).toBe('50');
    expect(text()).toContain('50%');

    await click('Cancel');
    expect(core.cancel).toHaveBeenCalled();
    finish();
    await settle();
    expect(heading()).toBe('Your card is ready');
  });

  it('says the card was removed, and starts again', async () => {
    const core = fakeCore({ write: vi.fn(async () => Promise.reject({ kind: 'card_removed' })) });
    await start(core);
    await click('Next');
    await click('Next');
    await click('Skip for now');
    await click('Close');
    await click('Erase and write');
    expect(heading()).toBe('The card was removed');
    expect([...target.querySelectorAll('li.step.failed')].map((s) => s.textContent.trim())).toEqual(['Writing to the card']);
    await click('Try again');
    expect(core.write).toHaveBeenCalledTimes(2);
  });

  it('says the check failed', async () => {
    const core = fakeCore({ write: vi.fn(async () => Promise.reject({ kind: 'check_failed' })) });
    await start(core);
    await click('Next');
    await click('Next');
    await click('Skip for now');
    await click('Close');
    await click('Erase and write');
    expect(heading()).toBe('The card didn’t pass the check');
    await click('Choose a card');
    expect(heading()).toBe('Choose your SD card');
  });
});

describe('problems before writing', () => {
  it('offers a file when the computer is offline', async () => {
    const core = fakeCore({ latestRelease: vi.fn(async () => Promise.reject(new Error('offline'))) });
    await start(core);
    expect(heading()).toBe('Couldn’t reach the internet');
    expect(text()).toContain('No internet connection');
    await click('Use an openCal file I already have');
    expect(core.pickImage).toHaveBeenCalled();
    expect(heading()).toBe('Make an openCal SD card');
    expect(text()).toContain('opencal-1.1.0.img.xz');
    await click('Next');
    await click('Next');
    await click('Skip for now');
    await click('Close');
    await click('Erase and write');
    expect(core.write).toHaveBeenCalledWith('disk4', { kind: 'file', path: '/Users/a/opencal-1.1.0.img.xz' });
  });

  it('tries the internet again', async () => {
    const latestRelease = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({ version: '1.2.0', size: 1e9 });
    await start(fakeCore({ latestRelease }));
    await click('Try again');
    expect(heading()).toBe('Make an openCal SD card');
    expect(text()).toContain('Version 1.2.0');
  });

  it('keeps Next off when every card is too small', async () => {
    await start(fakeCore({ listCards: vi.fn(async () => [CARDS[1]]) }));
    await click('Next');
    expect(button('Next').disabled).toBe(true);
    expect(text()).toContain('Any microSD card of 8 GB or more works.');
  });

  it('says when there is no card yet, and looks again', async () => {
    const listCards = vi.fn().mockResolvedValueOnce([]).mockResolvedValue(CARDS);
    await start(fakeCore({ listCards }));
    await click('Next');
    expect(text()).toContain('No card yet.');
    await click('Look again');
    expect(text()).toContain('SanDisk Ultra');
    expect(button('Next').disabled).toBe(false);
  });

  it('goes back from the card to welcome', async () => {
    await start(fakeCore());
    await click('Next');
    await click('Back');
    expect(heading()).toBe('Make an openCal SD card');
  });
});
