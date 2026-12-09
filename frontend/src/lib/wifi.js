// Connect to Wi-Fi (Figma "Setup / wifi" and "Device / wifi"): when the wall asks for it, the
// steps after Connect, and the words for each way it can fail. The screens are in
// settings/WifiSetup.svelte. The password is never kept here.

export const WAIT_INTERNET_MS = 30_000;
export const WAIT_CLOCK_MS = 60_000;
export const CHECK_EVERY_MS = 1_000;

/** This device can set up Wi-Fi and has no network at all: no cable and no Wi-Fi. */
export const offline = (network) => !!network?.wifi && !network.connected;

/**
 * Connect to Wi-Fi opens before anything else only on first run: no calendars yet, no network,
 * and not skipped. A wall with calendars that loses Wi-Fi keeps its events and says "Offline".
 */
export function needsWifiSetup({ network, sourcesKnown, sources, skipped }) {
  return !!sourcesKnown && sources.length === 0 && offline(network) && !skipped;
}

export const STEPS = ['join', 'internet', 'clock'];

/**
 * The three rows on the connecting screen, each `{ key, state, words }`. `phase` is the step in
 * progress ('join', 'internet', 'clock' or 'done'). `failed` is a failure from failure(), or null.
 */
export function steps(phase, ssid, failed = null) {
  const at = failed ? STEPS.indexOf(failed.step) : STEPS.indexOf(phase);
  const now = phase === 'done' ? STEPS.length : at;
  return STEPS.map((key, i) => {
    let state = 'waiting';
    if (failed && i === at) state = 'failed';
    else if (i < now) state = 'done';
    else if (!failed && i === now) state = 'active';
    let words = { join: `Joining ${ssid}`, internet: 'Reaching the internet', clock: 'Setting the clock' }[key];
    if (key === 'join' && state === 'done') words = `Joined ${ssid}`;
    if (state === 'failed') words = failed.row;
    return { key, state, words };
  });
}

/**
 * What a failure says: `{ step, row, lead, retry }`. `kind` is 'password', 'gone', 'back', 'join',
 * 'internet' or 'clock'. retry is the main button: type the password again, or try again.
 */
export function failure(kind) {
  switch (kind) {
    case 'password':
      return {
        step: 'join',
        row: 'Password didn’t work',
        lead: 'The password didn’t work. Check it on the router sticker and type it again.',
        retry: 'Type the password again'
      };
    case 'gone':
      return {
        step: 'join',
        row: 'Couldn’t find the network',
        lead: 'That network isn’t in range anymore. Look again and pick it from the list.',
        retry: null
      };
    case 'back':
      return {
        step: 'join',
        row: 'This computer is off its Wi-Fi',
        lead: 'This computer didn’t get back on its own Wi-Fi after the check. Reconnect it from its Wi-Fi menu, then try again.',
        retry: 'Try again'
      };
    case 'internet':
      return {
        step: 'internet',
        row: 'The internet didn’t answer',
        lead: 'openCal joined the network, but the internet didn’t answer. Check that the router is online, then try again.',
        retry: 'Try again'
      };
    case 'clock':
      return {
        step: 'clock',
        row: 'The clock didn’t set itself',
        lead: 'The internet works, but the clock didn’t set itself yet. Try again in a minute.',
        retry: 'Try again'
      };
    default:
      return {
        step: 'join',
        row: 'Couldn’t join',
        lead: 'openCal couldn’t join this network. Try again, or pick another one.',
        retry: 'Try again'
      };
  }
}

/** Which failure an error from POST /api/wifi/connect is. */
export function failureKind(error) {
  // The wall answers with a status; the installer's core with a kind (installer/core/src/lib.rs).
  if (error?.status === 401 || error?.kind === 'wrong_password') return 'password';
  if (error?.status === 404 || error?.kind === 'network_gone') return 'gone';
  if (error?.kind === 'not_back') return 'back';
  return 'join';
}

/**
 * Asks `check()` every `every` ms until `done(answer)` is true or `ms` runs out. Resolves true
 * when it got there. A failed check just tries again.
 */
export async function waitUntil(check, done, ms, { every = CHECK_EVERY_MS, sleep, clock = Date.now } = {}) {
  const pause = sleep ?? ((t) => new Promise((r) => setTimeout(r, t)));
  const end = clock() + ms;
  for (;;) {
    try {
      if (done(await check())) return true;
    } catch {
      // The next check tries again.
    }
    if (clock() >= end) return false;
    await pause(every);
  }
}

/** The hint under Wi-Fi in Device settings. */
export function wifiHint(network) {
  if (!network) return 'Checking the network…';
  if (network.connected === 'ethernet') return 'Using a network cable. Calendars need it to stay up to date.';
  if (network.connected === 'wifi') return 'Connected. Calendars need it to stay up to date.';
  if (!network.wifi) return 'Wi-Fi is set up on the openCal device itself.';
  return 'Not connected. Calendars can’t update until it is.';
}

/** The words beside the Wi-Fi icon in Device settings. */
export function wifiName(network) {
  if (network?.connected === 'ethernet') return 'Network cable';
  if (network?.connected === 'wifi') return network.network ?? 'Wi-Fi';
  return 'Not connected';
}

/** The lead on the Wi-Fi screen in settings. */
export function settingsLead(network) {
  if (network?.connected === 'wifi' && network.network) {
    return `openCal is on ${network.network}. Pick another network to switch. Your calendars stay on screen while it changes.`;
  }
  return 'openCal needs the internet to bring in your calendars and set the clock. Pick your home network.';
}
