import { describe, expect, it, vi } from 'vitest';
import {
  calendarsLine,
  cardSize,
  createBridge,
  downloadSize,
  errorFor,
  installerFetch,
  nextStep,
  previousStep,
  progressText,
  stepLabel,
  tauriBridge,
  writeSteps
} from './installer.js';

describe('steps', () => {
  it('numbers the five steps and nothing else', () => {
    expect(stepLabel('welcome')).toBe('Step 1 of 5');
    expect(stepLabel('card')).toBe('Step 2 of 5');
    expect(stepLabel('erase')).toBe('Step 5 of 5');
    expect(stepLabel('writing')).toBe('');
    expect(stepLabel('done')).toBe('');
  });

  it('goes forward and back in order', () => {
    expect(nextStep('welcome')).toBe('card');
    expect(nextStep('wifi')).toBe('calendars');
    expect(nextStep('erase')).toBe('writing');
    expect(previousStep('card')).toBe('welcome');
    expect(previousStep('welcome')).toBe('welcome');
  });
});

describe('sizes', () => {
  it('names a card by the size it was sold as', () => {
    expect(cardSize(31_914_983_424)).toBe('32 GB');
    expect(cardSize(15_931_539_456)).toBe('16 GB');
    expect(cardSize(7_948_206_080)).toBe('8 GB');
    expect(cardSize(3_965_190_144)).toBe('4 GB');
    expect(cardSize(998_445_268_992)).toBe('1 TB');
  });

  it('falls back to the plain size for odd ones', () => {
    expect(cardSize(20e9)).toBe('20 GB');
    expect(cardSize(5.5e9)).toBe('5.5 GB');
  });

  it('shows a download in GB or MB', () => {
    expect(downloadSize(1_134_000_000)).toBe('1.1 GB');
    expect(downloadSize(450_000_000)).toBe('450 MB');
  });
});

describe('progressText', () => {
  it('gives the percent and the time left', () => {
    expect(progressText(62, 100, 6.2 * 60_000)).toBe('62%, about 4 minutes left');
    expect(progressText(50, 100, 60_000)).toBe('50%, about 1 minute left');
    expect(progressText(90, 100, 60_000)).toBe('90%, less than a minute left');
  });

  it('shows only the percent before there is a time, and nothing with no total', () => {
    expect(progressText(0, 100, 0)).toBe('0%');
    expect(progressText(100, 100, 1000)).toBe('100%');
    expect(progressText(5, 0, 1000)).toBe('');
  });
});

describe('writeSteps', () => {
  const states = (rows) => rows.map((r) => [r.key, r.state]);

  it('marks what is done, what is running and what is next', () => {
    expect(states(writeSteps('write'))).toEqual([['download', 'done'], ['write', 'active'], ['check', 'next'], ['setup', 'next']]);
    expect(states(writeSteps('done'))).toEqual([['download', 'done'], ['write', 'done'], ['check', 'done'], ['setup', 'done']]);
  });

  it('marks the step that failed', () => {
    expect(states(writeSteps('check', { failedAt: 'check' }))).toEqual([
      ['download', 'done'], ['write', 'done'], ['check', 'failed'], ['setup', 'next']
    ]);
  });

  it('has no download for a file on the computer, and names the version', () => {
    expect(writeSteps('write', { local: true }).map((r) => r.key)).toEqual(['write', 'check', 'setup']);
    expect(writeSteps('write', { version: '1.2.0' })[0].words).toBe('Downloaded openCal 1.2.0');
  });
});

describe('errors', () => {
  it('has a screen for each kind, and a plain one for anything else', () => {
    expect(errorFor('card_removed').title).toBe('The card was removed');
    expect(errorFor('check_failed').step).toBe('check');
    expect(errorFor('something new').title).toBe('The card wasn’t written');
  });
});

describe('calendarsLine', () => {
  const people = [{ id: 1, name: 'Alex' }, { id: 2, name: 'Jordan' }];

  it('names each person once per kind of calendar', () => {
    const sources = [
      { person_id: 1, source_label: 'Proton' },
      { person_id: 1, source_label: 'Proton' },
      { person_id: 2, source_label: 'Share link' },
      { person_id: null, source_label: 'Share link' }
    ];
    expect(calendarsLine(people, sources)).toBe('Alex (Proton), Jordan (Share link), No one yet (Share link)');
  });

  it('says when there are none', () => {
    expect(calendarsLine(people, [])).toBe('None, add them on the wall');
  });
});

describe('createBridge', () => {
  it('calls the core by its command names', async () => {
    const invoke = vi.fn(async () => 'ok');
    const listen = vi.fn(async () => () => {});
    const bridge = createBridge(invoke, listen);
    await bridge.setWifi('Park home', '', true);
    await bridge.write('disk4', { kind: 'release', version: '1.2.0' });
    expect(invoke).toHaveBeenCalledWith('set_wifi', { ssid: 'Park home', password: null, hidden: true });
    expect(invoke).toHaveBeenCalledWith('write_card', { cardId: 'disk4', image: { kind: 'release', version: '1.2.0' } });
    const handler = vi.fn();
    bridge.onProgress(handler);
    listen.mock.calls[0][1]({ payload: { phase: 'write', done: 1, total: 2 } });
    expect(listen.mock.calls[0][0]).toBe('write-progress');
    expect(handler).toHaveBeenCalledWith({ phase: 'write', done: 1, total: 2 });
  });

  it('is null outside Tauri', () => {
    expect(tauriBridge({})).toBeNull();
    expect(tauriBridge({ __TAURI__: { core: { invoke() {} }, event: { listen() {} } } })).not.toBeNull();
  });
});

describe('installerFetch', () => {
  const bridge = { scanWifi: vi.fn(async () => [{ ssid: 'Park home', bars: 4, secure: true, connected: false }]) };

  it('sends /api calls to the helper', async () => {
    const realFetch = vi.fn(async () => new Response('[]'));
    const f = installerFetch({ helperBase: 'http://127.0.0.1:5001', bridge, realFetch });
    await f('/api/people', { method: 'GET' });
    expect(realFetch).toHaveBeenCalledWith('http://127.0.0.1:5001/api/people', { method: 'GET' });
  });

  it('answers the Wi-Fi list from the computer and never says the wall is online', async () => {
    const realFetch = vi.fn();
    const f = installerFetch({ helperBase: 'http://127.0.0.1:5001', bridge, realFetch });
    expect(await (await f('/api/wifi/networks')).json()).toEqual([{ ssid: 'Park home', bars: 4, secure: true, connected: false }]);
    expect((await (await f('/api/network')).json()).connected).toBe(false);
    expect(realFetch).not.toHaveBeenCalled();
  });

  it('says plainly when the scan or the helper fails', async () => {
    const f = installerFetch({ helperBase: null, bridge: { scanWifi: async () => { throw new Error('no'); } }, realFetch: vi.fn() });
    expect((await f('/api/wifi/networks')).status).toBe(503);
    const helperMissing = await f('/api/people');
    expect(helperMissing.status).toBe(503);
    expect((await helperMissing.json()).detail).toMatch(/helper/);
  });

  // Issue #84: a Mac or Windows 11 without Location permission hides every network, and the
  // list was blank. The person is told how to allow it.
  it('says how to allow Location when the computer hides Wi-Fi names', async () => {
    const hidden = { scanWifi: async () => { throw { kind: 'location_off' }; } };
    const answer = await installerFetch({ helperBase: null, bridge: hidden, realFetch: vi.fn() })('/api/wifi/networks');
    expect(answer.status).toBe(503);
    const { detail } = await answer.json();
    expect(detail).toMatch(/Location/);
    expect(detail).toMatch(/Other network/);
  });

  it('says plainly when the scan fails for another reason', async () => {
    const broken = { scanWifi: async () => { throw { kind: 'failed' }; } };
    const answer = await installerFetch({ helperBase: null, bridge: broken, realFetch: vi.fn() })('/api/wifi/networks');
    expect((await answer.json()).detail).toBe('This computer couldn’t look for Wi-Fi networks. Try again, or skip this step.');
  });

  it('leaves anything else alone', async () => {
    const realFetch = vi.fn(async () => new Response('font'));
    const f = installerFetch({ helperBase: 'http://h', bridge, realFetch });
    await f('/assets/nunito.woff2');
    expect(realFetch).toHaveBeenCalledWith('/assets/nunito.woff2', {});
  });
});
