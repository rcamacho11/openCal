// The SD card installer (issue #79, page 18 of the diagrams, Figma "openCal / Installer").
// It runs the wall's own Svelte screens in a Tauri window. This file holds what isn't a screen:
// the order of the steps, the words that change, the bridge to the Rust core, and the fetch
// that sends the wall's /api calls to the sign-in helper.

// The steps people see as "Step n of 5", in order.
export const STEPS = ['welcome', 'card', 'wifi', 'calendars', 'erase'];

/** "Step 2 of 5", or '' for screens outside the steps (writing, done, errors). */
export function stepLabel(screen) {
  const n = STEPS.indexOf(screen);
  return n < 0 ? '' : `Step ${n + 1} of ${STEPS.length}`;
}

/** The screen after `screen`, and the one before it. */
export function nextStep(screen) {
  const n = STEPS.indexOf(screen);
  return n < 0 || n === STEPS.length - 1 ? 'writing' : STEPS[n + 1];
}
export function previousStep(screen) {
  const n = STEPS.indexOf(screen);
  return n <= 0 ? 'welcome' : STEPS[n - 1];
}

/**
 * A card's size the way it's sold: 31.9 billion bytes is a "32 GB" card. Makers count
 * 1 GB as a billion bytes and cards come a little under, so round up to the usual sizes.
 */
const SOLD = [2, 4, 8, 16, 32, 64, 128, 256, 512, 1000, 2000];
export function cardSize(bytes) {
  const gb = bytes / 1e9;
  const sold = SOLD.find((s) => gb <= s * 1.0001 && gb >= s * 0.85);
  if (sold) return sold >= 1000 ? `${sold / 1000} TB` : `${sold} GB`;
  return gb >= 10 ? `${Math.round(gb)} GB` : `${gb.toFixed(1)} GB`;
}

/** "1.1 GB" for a download. */
export function downloadSize(bytes) {
  return bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(bytes / 1e6))} MB`;
}

/** "62%, about 4 minutes left" while writing. Under a minute, or with no time yet, less. */
export function progressText(done, total, elapsedMs) {
  if (!total) return '';
  const share = Math.min(1, Math.max(0, done / total));
  const percent = `${Math.floor(share * 100)}%`;
  if (share <= 0 || share >= 1 || !elapsedMs) return percent;
  const leftMs = (elapsedMs / share) * (1 - share);
  const minutes = Math.round(leftMs / 60_000);
  if (minutes < 1) return `${percent}, less than a minute left`;
  return `${percent}, about ${minutes} minute${minutes === 1 ? '' : 's'} left`;
}

// What goes wrong while writing, by the core's error kind, as screens.
export const WRITE_ERRORS = {
  card_removed: {
    title: 'The card was removed',
    lead: 'Writing stopped part way, so the card won’t start a Pi as it is. Put it back in and start again. Nothing on this computer was changed.',
    step: 'write'
  },
  check_failed: {
    title: 'The card didn’t pass the check',
    lead: 'What was read back from the card doesn’t match what was written. The card may be worn out. Try again, or use a different card.',
    step: 'check'
  },
  download_failed: {
    title: 'Couldn’t download openCal',
    lead: 'The download stopped or didn’t match what GitHub said it should be. Check this computer is online and try again.',
    step: 'download'
  },
  not_allowed: {
    title: 'The card wasn’t written',
    lead: 'The installer needs your computer’s permission to write to the card. Try again and allow it when your computer asks.',
    step: 'write'
  },
  failed: {
    title: 'The card wasn’t written',
    lead: 'Something went wrong while writing. Put the card back in if it came out, and try again.',
    step: 'write'
  }
};
export const errorFor = (kind) => WRITE_ERRORS[kind] ?? WRITE_ERRORS.failed;

// The steps on "Writing openCal to your card", as the wall's Steps card wants them.
const WRITE_WORDS = [
  ['download', 'Downloading openCal', 'Downloaded openCal'],
  ['write', 'Writing to the card', 'Written to the card'],
  ['check', 'Checking the card', 'Checked the card'],
  ['setup', 'Adding your Wi-Fi and calendars', 'Added your Wi-Fi and calendars']
];

/**
 * phase: the step in progress ('download', 'write', 'check', 'setup' or 'done').
 * failedAt: the step that failed, if one did. local: an image file is used, so no download.
 */
export function writeSteps(phase, { failedAt = null, local = false, version = '' } = {}) {
  const order = WRITE_WORDS.map((w) => w[0]);
  const at = order.indexOf(failedAt ?? phase);
  return WRITE_WORDS.filter((w) => !(local && w[0] === 'download')).map(([key, doing, done], i0) => {
    const i = order.indexOf(key);
    let state = 'next';
    if (phase === 'done' || i < at) state = 'done';
    else if (i === at) state = failedAt ? 'failed' : 'active';
    let words = state === 'done' ? done : doing;
    if (key === 'download' && version) words = `${words} ${version}`;
    return { key, state, words };
  });
}

/** One line per account for "Erase this card?": "Alex (Proton), Jordan (Share link)". */
export function calendarsLine(people, sources) {
  const named = new Map(people.map((p) => [p.id, p.name]));
  const seen = new Set();
  const parts = [];
  for (const s of sources) {
    const who = named.get(s.person_id) ?? 'No one yet';
    const part = `${who} (${s.source_label ?? 'Calendar'})`;
    if (!seen.has(part)) {
      seen.add(part);
      parts.push(part);
    }
  }
  return parts.length ? parts.join(', ') : 'None, add them on the wall';
}

// ---------------------------------------------------------------- the Rust core

/**
 * The commands of installer/src-tauri, behind plain functions so screens and tests don't need
 * Tauri. `invoke` and `listen` are Tauri's own (window.__TAURI__.core and .event).
 * Secrets go one way only: the Wi-Fi password is sent to the core and never comes back, and the
 * sign-ins are taken by the core straight from the helper, never through this page.
 */
export function createBridge(invoke, listen) {
  return {
    latestRelease: () => invoke('latest_release'),
    pickImage: () => invoke('pick_image'),
    listCards: () => invoke('list_cards'),
    scanWifi: () => invoke('scan_wifi'),
    setWifi: (ssid, password, hidden = false) => invoke('set_wifi', { ssid, password: password || null, hidden }),
    clearWifi: () => invoke('clear_wifi'),
    helper: () => invoke('signin_helper'),
    write: (cardId, image) => invoke('write_card', { cardId, image }),
    cancel: () => invoke('cancel_write'),
    onProgress: (handler) => listen('write-progress', (event) => handler(event.payload))
  };
}

/** The Tauri bridge when the page runs inside the installer, else null. */
export function tauriBridge(win = globalThis) {
  const tauri = win.__TAURI__;
  if (!tauri?.core?.invoke || !tauri?.event?.listen) return null;
  return createBridge(tauri.core.invoke, tauri.event.listen);
}

/**
 * The wall's screens fetch /api/... from the page's own server. In the installer the page comes
 * from Tauri, so this sends those calls to the sign-in helper on 127.0.0.1, and answers the Wi-Fi
 * calls from the core instead: the computer scans, and the network is only saved for the card.
 * Anything that isn't /api goes to the real fetch untouched.
 */
export function installerFetch({ helperBase, bridge, realFetch = globalThis.fetch }) {
  const json = (body, status = 200) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
  return async (input, init = {}) => {
    const path = typeof input === 'string' ? input : input.url;
    if (!path.startsWith('/api/')) return realFetch(input, init);
    if (path === '/api/wifi/networks') {
      try {
        return json(await bridge.scanWifi());
      } catch (error) {
        // A Mac, and Windows 11, hide every Wi-Fi name until the installer may use Location.
        const detail =
          error?.kind === 'location_off'
            ? 'This computer hides Wi-Fi names until openCal Installer may use Location. Turn on Location for it in the computer’s Privacy settings, then look again, or type the name with Other network.'
            : 'This computer couldn’t look for Wi-Fi networks. Try again, or skip this step.';
        return json({ detail }, 503);
      }
    }
    // The computer's own connection isn't the wall's, so the Wi-Fi screen never skips itself.
    if (path === '/api/network') return json({ connected: false, network: null, internet: false, clock_synced: false });
    if (!helperBase) return json({ detail: 'The sign-in helper isn’t running. Close the installer and open it again.' }, 503);
    return realFetch(helperBase + path, init);
  };
}
