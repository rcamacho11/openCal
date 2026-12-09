<script>
  // The SD card installer (issue #79, Figma "openCal / Installer", page 18 of the diagrams).
  //   welcome -> choose your SD card -> Wi-Fi (the wall's own screens) -> calendars (the wall's
  //   own sign-in screens, talking to the sign-in helper) -> erase this card? -> writing -> done.
  // bridge: lib/installer.js createBridge, the Rust core. The Wi-Fi password goes straight to the
  // core and the sign-ins go from the helper to the core, so neither is ever kept in this page.
  import { onMount } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Flow from '../settings/Flow.svelte';
  import Steps from '../settings/Steps.svelte';
  import WifiSetup from '../settings/WifiSetup.svelte';
  import SignIn from '../settings/SignIn.svelte';
  import AddShareLink from '../settings/AddShareLink.svelte';
  import { getPeople, getSources } from '../lib/api.js';
  import {
    calendarsLine,
    cardSize,
    downloadSize,
    errorFor,
    installerFetch,
    progressText,
    stepLabel,
    writeSteps
  } from '../lib/installer.js';

  // patchFetch: send the wall screens' /api calls to the helper (off in tests that pass a fetch).
  let { bridge, patchFetch = true } = $props();

  // The Wi-Fi screen comes before the helper starts, so its scan is answered by this computer
  // from the start (issue #84). The helper's address is added once it runs.
  const pageFetch = globalThis.fetch;
  const routeFetch = (helperBase) => {
    if (patchFetch) globalThis.fetch = installerFetch({ helperBase, bridge, realFetch: pageFetch });
  };
  routeFetch(null);

  // 'welcome', 'card', 'wifi', 'calendars', 'link', 'erase', 'writing', 'done' or 'failed'.
  let screen = $state('welcome');

  // Which openCal: the newest release, or a file already on this computer.
  let release = $state(null);
  let releaseState = $state('looking'); // 'looking', 'ok' or 'offline'
  let imageFile = $state(null); // { path, name } from the file picker
  let useFile = $state(false);
  let image = $derived(useFile ? imageFile && { kind: 'file', path: imageFile.path } : release && { kind: 'release', version: release.version });

  let cards = $state([]);
  let cardsState = $state('looking'); // 'looking', 'ok' or 'failed'
  let cardId = $state(null);
  let card = $derived(cards.find((c) => c.id === cardId) ?? null);
  let tooSmallOnly = $derived(cards.length > 0 && cards.every((c) => c.too_small));

  let wifiName = $state(null);
  let helperReady = $state(false);
  let people = $state([]);
  let sources = $state([]);

  let phase = $state('download');
  let progress = $state({ done: 0, total: 0 });
  let phaseStarted = $state(0);
  let now = $state(Date.now());
  let failedKind = $state(null);
  let failedAt = $state(null);

  let local = $derived(useFile);
  let rows = $derived(writeSteps(phase, { failedAt, local, version: release?.version && !local ? release.version : '' }));
  let problem = $derived(failedKind ? errorFor(failedKind) : null);

  async function lookForRelease() {
    releaseState = 'looking';
    try {
      release = await bridge.latestRelease();
      releaseState = 'ok';
    } catch {
      release = null;
      releaseState = 'offline';
      useFile = !!imageFile;
    }
  }

  async function pickFile() {
    useFile = true;
    try {
      const picked = await bridge.pickImage();
      if (picked) imageFile = picked;
    } catch {
      // Closing the picker is fine.
    }
    if (!imageFile && releaseState === 'ok') useFile = false;
  }

  async function lookForCards() {
    cardsState = 'looking';
    try {
      cards = await bridge.listCards();
      cardsState = 'ok';
      const usable = cards.filter((c) => !c.too_small);
      if (!usable.some((c) => c.id === cardId)) cardId = usable.length === 1 ? usable[0].id : null;
    } catch {
      cards = [];
      cardsState = 'failed';
    }
  }

  function toCards() {
    screen = 'card';
    lookForCards();
  }

  async function startHelper() {
    if (helperReady) return;
    const { base } = await bridge.helper();
    routeFetch(base);
    helperReady = true;
  }

  async function reloadCalendars() {
    try {
      [people, sources] = await Promise.all([getPeople(), getSources()]);
    } catch {
      // The sign-in screens say what went wrong; the summary just stays as it was.
    }
  }

  async function toCalendars() {
    screen = 'calendars';
    try {
      await startHelper();
      await reloadCalendars();
    } catch {
      helperReady = false;
    }
  }

  function wifiSaved(saved) {
    wifiName = saved?.ssid ?? null;
    toCalendars();
  }

  async function skipWifi() {
    wifiName = null;
    await bridge.clearWifi().catch(() => {});
    toCalendars();
  }

  async function toErase() {
    await reloadCalendars();
    screen = 'erase';
  }

  async function write() {
    failedKind = null;
    failedAt = null;
    phase = local ? 'write' : 'download';
    progress = { done: 0, total: 0 };
    phaseStarted = Date.now();
    screen = 'writing';
    try {
      await bridge.write(cardId, image);
      phase = 'done';
      screen = 'done';
    } catch (error) {
      failedKind = typeof error === 'object' && error?.kind ? error.kind : 'failed';
      failedAt = errorFor(failedKind).step;
      screen = 'failed';
    }
  }

  async function cancel() {
    await bridge.cancel().catch(() => {});
  }

  function again() {
    cardId = null;
    toCards();
  }

  onMount(() => {
    lookForRelease();
    const stop = bridge.onProgress((p) => {
      if (p.phase !== phase) phaseStarted = Date.now();
      phase = p.phase;
      progress = { done: p.done ?? 0, total: p.total ?? 0 };
      now = Date.now();
    });
    return () => Promise.resolve(stop).then((f) => typeof f === 'function' && f());
  });
</script>

<div class="installer">
  {#if screen === 'welcome'}
    <Flow
      brand
      step={stepLabel('welcome')}
      title={releaseState === 'offline' && !imageFile ? 'Couldn’t reach the internet' : 'Make an openCal SD card'}
      lead={releaseState === 'offline' && !imageFile
        ? 'openCal looks for its newest version online, and this computer seems to be offline. Check the connection and try again, or use an openCal file you already have.'
        : 'This puts openCal on a microSD card for your Raspberry Pi. You need a card of 8 GB or more and about 15 minutes.'}
    >
      {#snippet actions()}
        {#if releaseState === 'offline' && !imageFile}
          <button class="pill-button primary" onclick={lookForRelease}><Icon name="sync" size={22} />Try again</button>
        {:else}
          <button class="pill-button primary" disabled={!image} onclick={toCards}>Next</button>
        {/if}
      {/snippet}
      <button
        class="option"
        class:on={!useFile && releaseState === 'ok'}
        class:error={releaseState === 'offline'}
        aria-pressed={!useFile && releaseState === 'ok'}
        disabled={releaseState !== 'ok'}
        onclick={() => (useFile = false)}
      >
        <span class="radio"></span>
        <Icon name="download" size={26} />
        <span class="words">
          <strong>Newest openCal</strong>
          {#if releaseState === 'ok'}
            <span>Version {release.version}, downloaded while the card is written ({downloadSize(release.size)}).</span>
          {:else if releaseState === 'looking'}
            <span>Looking for the newest version…</span>
          {:else}
            <span>Needs the internet to download.</span>
            <span class="problem"><Icon name="problem" size={18} />No internet connection</span>
          {/if}
        </span>
      </button>
      <button class="option" class:on={useFile && imageFile} aria-pressed={!!(useFile && imageFile)} onclick={pickFile}>
        <span class="radio"></span>
        <Icon name="notes" size={26} />
        <span class="words">
          <strong>Use an openCal file I already have</strong>
          <span>{imageFile ? imageFile.name : 'For a computer without internet. Pick an opencal .img.xz file.'}</span>
        </span>
      </button>
    </Flow>
  {:else if screen === 'card'}
    <Flow
      where="Make an SD card"
      onback={() => (screen = 'welcome')}
      step={stepLabel('card')}
      title="Choose your SD card"
      lead="Put the card in this computer’s card reader. Only removable cards show here, never this computer’s own disks."
    >
      {#snippet hint()}
        {#if tooSmallOnly}<Icon name="sd card" size={20} />Any microSD card of 8 GB or more works. 16 or 32 GB leaves room for updates.{/if}
      {/snippet}
      {#snippet actions()}
        <button class="pill-button primary" disabled={!card} onclick={() => (screen = 'wifi')}>Next</button>
      {/snippet}
      <div class="list-head">
        <span>Cards found</span>
        <button class="pill-button" disabled={cardsState === 'looking'} onclick={lookForCards}><Icon name="sync" size={22} />Look again</button>
      </div>
      {#if cardsState === 'failed'}
        <p class="empty">This computer couldn’t list its cards. Try Look again.</p>
      {:else if cardsState === 'ok' && !cards.length}
        <p class="empty">No card yet. Put one in the card reader, then tap Look again.</p>
      {/if}
      {#each cards as c (c.id)}
        <button
          class="option"
          class:on={c.id === cardId}
          class:faded={c.too_small}
          aria-pressed={c.id === cardId}
          disabled={c.too_small}
          onclick={() => (cardId = c.id)}
        >
          <span class="radio"></span>
          <Icon name="sd card" size={26} />
          <span class="words">
            <strong>{c.name}</strong>
            <span>{cardSize(c.size)}, {c.reader}</span>
            {#if c.too_small}<span class="problem"><Icon name="problem" size={18} />Too small. openCal needs 8 GB or more.</span>{/if}
          </span>
        </button>
      {/each}
    </Flow>
  {:else if screen === 'wifi'}
    <WifiSetup mode="setup" save={bridge.setWifi} onskip={skipWifi} ondone={wifiSaved} />
  {:else if screen === 'calendars'}
    {#if helperReady}
      <SignIn {people} {sources} onback={() => (screen = 'wifi')} onclose={toErase} onsharelink={() => (screen = 'link')} ondone={toErase} />
    {:else}
      <Flow where="Make an SD card" onback={() => (screen = 'wifi')} step={stepLabel('calendars')} title="Add your calendars" lead="Getting sign-in ready…">
        {#snippet actions()}
          <button class="pill-button" onclick={toErase}>Skip</button>
        {/snippet}
        <span></span>
      </Flow>
    {/if}
  {:else if screen === 'link'}
    <AddShareLink {people} onclose={() => (screen = 'calendars')} ondone={async () => (await reloadCalendars(), (screen = 'calendars'))} />
  {:else if screen === 'erase'}
    <Flow
      where="Make an SD card"
      onback={() => (screen = 'calendars')}
      step={stepLabel('erase')}
      title="Erase this card?"
      lead={`Everything on ${card?.name ?? 'the card'} (${card ? cardSize(card.size) : ''}) will be deleted, then openCal is written to it. Your computer will ask for your password to allow this.`}
    >
      {#snippet actions()}
        <button class="pill-button danger" onclick={write}><Icon name="remove" size={22} />Erase and write</button>
      {/snippet}
      <dl class="summary">
        <div><dt><Icon name="sd card" />SD card</dt><dd>{card?.name}, {card ? cardSize(card.size) : ''}</dd></div>
        <div><dt><Icon name="download" />openCal</dt><dd>{useFile ? imageFile?.name : `Version ${release?.version}`}</dd></div>
        <div><dt><Icon name="wifi" />Wi-Fi</dt><dd>{wifiName ?? 'Set up on the wall'}</dd></div>
        <div><dt><Icon name="add person" />Calendars</dt><dd>{calendarsLine(people, sources)}</dd></div>
      </dl>
    </Flow>
  {:else if screen === 'writing' || screen === 'failed'}
    <Flow
      brand
      title={problem ? problem.title : 'Writing openCal to your card'}
      lead={problem ? problem.lead : 'Leave the card in until this says it’s ready. It’s ejected for you at the end.'}
    >
      {#snippet actions()}
        {#if problem}
          <button class="pill-button primary" onclick={write}><Icon name="sync" size={22} />Try again</button>
          <button class="pill-button" onclick={again}>Choose a card</button>
        {:else}
          <button class="pill-button" onclick={cancel}>Cancel</button>
        {/if}
      {/snippet}
      <Steps steps={rows} />
      {#if !problem && progress.total}
        <div class="progress" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow={Math.floor((progress.done / progress.total) * 100)}>
          <div class="bar"><div class="done" style:width="{(progress.done / progress.total) * 100}%"></div></div>
          <span>{progressText(progress.done, progress.total, now - phaseStarted)}</span>
        </div>
      {/if}
    </Flow>
  {:else if screen === 'done'}
    <Flow brand title="Your card is ready" lead="It’s been checked and ejected, so you can take it out now.">
      {#snippet hint()}
        {#if sources.length}<Icon name="private" size={20} />Keep the card safe until the wall has started once. Then your calendar sign-ins move into the wall’s encrypted storage and are wiped from the card.{/if}
      {/snippet}
      {#snippet actions()}
        <button class="pill-button primary" onclick={() => window.close()}>Close</button>
        <button class="pill-button" onclick={again}>Make another card</button>
      {/snippet}
      <ol class="next">
        <li><span class="n">1</span>Put the card in the Raspberry Pi.</li>
        <li><span class="n">2</span>Connect the touchscreen, then the power.</li>
        <li><span class="n">3</span>Wait a few minutes. The first start restarts once, then the wall joins your Wi-Fi, asks for your location and shows your calendars.</li>
      </ol>
    </Flow>
  {/if}
</div>

<style>
  .installer {
    height: 100vh;
    box-sizing: border-box;
    padding: 24px 28px;
    display: flex;
    flex-direction: column;
    background: var(--theme-background);
    color: var(--theme-text);
  }

  .option {
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 18px 20px;
    border-radius: 18px;
    background: var(--theme-surface);
    color: var(--theme-text);
    text-align: left;
    box-shadow: inset 0 0 0 2px transparent;
  }

  .option.on {
    box-shadow: inset 0 0 0 2px var(--theme-accent);
  }

  .option.error {
    box-shadow: inset 0 0 0 2px var(--theme-error);
  }

  .option:disabled {
    cursor: default;
  }

  .option.faded > :not(.words),
  .option.faded .words > :not(.problem) {
    opacity: 0.6;
  }

  .radio {
    flex: none;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 2px var(--theme-muted);
  }

  .option.on .radio {
    background: var(--theme-accent);
    box-shadow: inset 0 0 0 8px var(--theme-accent), inset 0 0 0 13px var(--theme-on-accent);
  }

  .words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    font-size: 15px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .words strong {
    font-size: 19px;
    font-weight: 800;
    color: var(--theme-text);
  }

  .problem {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--theme-error);
    font-weight: 800;
  }

  .list-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding: 0 4px;
    font-size: 15px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .empty {
    margin: 0;
    padding: 18px 20px;
    border-radius: 18px;
    background: var(--theme-surface);
    font-size: 16px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .pill-button.danger {
    background: var(--theme-error);
    color: var(--theme-on-accent);
  }

  .summary {
    margin: 0;
    padding: 12px;
    border-radius: 24px;
    background: var(--theme-surface);
  }

  .summary div {
    display: flex;
    align-items: center;
    min-height: 68px;
    padding: 0 16px;
    gap: 16px;
  }

  .summary dt {
    flex: none;
    width: 170px;
    display: flex;
    align-items: center;
    gap: 16px;
    font-size: 16px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .summary dd {
    margin: 0;
    font-size: 19px;
    font-weight: 800;
  }

  .progress {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding: 0 4px;
    font-size: 15px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .bar {
    height: 8px;
    border-radius: 4px;
    background: var(--theme-raised);
    overflow: hidden;
  }

  .bar .done {
    height: 100%;
    border-radius: 4px;
    background: var(--theme-accent);
  }

  .next {
    margin: 0;
    padding: 12px;
    list-style: none;
    border-radius: 24px;
    background: var(--theme-surface);
  }

  .next li {
    display: flex;
    align-items: flex-start;
    gap: 18px;
    padding: 18px 16px;
    font-size: 18px;
    font-weight: 700;
    line-height: 26px;
  }

  .n {
    flex: none;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--theme-raised);
    font-size: 16px;
    font-weight: 800;
  }
</style>
