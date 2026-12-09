<script>
  // Connect to Wi-Fi (Figma "Setup / 1 wifi list" to "4 failed", and "Device / wifi"). On first
  // run it opens before anything else when the wall has no network, and skips itself as soon as
  // a cable is plugged in. In settings it changes or forgets the network.
  //
  // The password lives only in the field until Connect, is sent once with
  // POST /api/wifi/connect, and the field is cleared at once (docs/security.md).
  import { onMount, tick } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import WifiBars from '../components/WifiBars.svelte';
  import Flow from './Flow.svelte';
  import Steps from './Steps.svelte';
  import { connectWifi, forgetWifi, getNetwork, getWifiNetworks } from '../lib/api.js';
  import { keyboardState } from '../lib/keyboardState.svelte.js';
  import {
    failure,
    failureKind,
    settingsLead,
    steps,
    WAIT_CLOCK_MS,
    WAIT_INTERNET_MS,
    waitUntil
  } from '../lib/wifi.js';

  // mode: 'setup' (first run) or 'settings'. network: GET /api/network as last known.
  // ondone(network) runs once the wall is online (setup) or after a change (settings).
  // save(ssid, password, hidden): the SD card installer's way. The computer joins the network for a
  // moment to check the password, then the network is kept for the card.
  let { mode = 'setup', network = null, onskip = null, onback = null, ondone, save = null } = $props();

  // 'list', 'password', 'connecting' or 'failed'.
  let screen = $state('list');
  let networks = $state([]);
  let looking = $state(false);
  let listProblem = $state('');
  // The network being joined: { ssid, secure, hidden }.
  let chosen = $state(null);
  let ssidText = $state('');
  let password = $state('');
  let showPassword = $state(false);
  let phase = $state('join');
  let failed = $state(null);
  let forgetting = $state(false);

  let setup = $derived(mode === 'setup');
  let where = $derived(setup ? 'Set up openCal' : 'Settings');
  let name = $derived(chosen?.hidden ? ssidText.trim() || 'the network' : chosen?.ssid ?? '');
  let rows = $derived(steps(phase, name, failed));

  async function look() {
    looking = true;
    listProblem = '';
    try {
      networks = await getWifiNetworks();
    } catch (error) {
      listProblem = error.status ? error.message : 'openCal couldn’t look for networks. Try again.';
    } finally {
      looking = false;
    }
  }

  async function pick(row) {
    if (row.connected) return;
    chosen = { ssid: row.ssid, secure: row.secure, hidden: false };
    failed = null;
    if (!row.secure) return join();
    password = '';
    showPassword = false;
    screen = 'password';
    await tick();
    document.getElementById('wifi-password')?.focus();
  }

  async function other() {
    chosen = { ssid: '', secure: true, hidden: true };
    ssidText = '';
    password = '';
    failed = null;
    screen = 'password';
    await tick();
    document.getElementById('wifi-name')?.focus();
  }

  function submit(e) {
    e.preventDefault();
    if (chosen.hidden && !ssidText.trim()) return;
    join();
  }

  // Join, then wait for the internet and the clock. Each step shows as it finishes.
  async function join() {
    const ssid = chosen.hidden ? ssidText.trim() : chosen.ssid;
    const secret = password;
    password = '';
    showPassword = false;
    failed = null;
    phase = 'join';
    if (save) {
      // The installer joins the network from the computer to check the password (issue #84).
      screen = 'connecting';
      try {
        await save(ssid, secret, chosen.hidden);
      } catch (error) {
        failed = failure(failureKind(error));
        screen = 'failed';
        return;
      }
      return ondone({ ssid });
    }
    screen = 'connecting';
    try {
      network = await connectWifi(ssid, secret, chosen.hidden);
    } catch (error) {
      failed = failure(failureKind(error));
      screen = 'failed';
      return;
    }
    await settle();
  }

  async function settle() {
    failed = null;
    screen = 'connecting';
    phase = 'internet';
    const check = async () => (network = await getNetwork());
    if (!(network?.internet || (await waitUntil(check, (n) => n.internet, WAIT_INTERNET_MS)))) {
      failed = failure('internet');
      screen = 'failed';
      return;
    }
    phase = 'clock';
    if (!(network?.clock_synced || (await waitUntil(check, (n) => n.clock_synced, WAIT_CLOCK_MS)))) {
      failed = failure('clock');
      screen = 'failed';
      return;
    }
    phase = 'done';
    if (setup) return ondone(network);
    screen = 'list';
    ondone(network);
    look();
  }

  function retry() {
    if (failed.step === 'join') {
      if (chosen.secure) {
        screen = 'password';
        tick().then(() => document.getElementById(chosen.hidden ? 'wifi-name' : 'wifi-password')?.focus());
      } else join();
      return;
    }
    settle();
  }

  async function forget() {
    forgetting = true;
    listProblem = '';
    try {
      await forgetWifi();
      network = await getNetwork();
      ondone(network);
      await look();
    } catch (error) {
      listProblem = error.status ? error.message : 'openCal couldn’t forget that network. Try again.';
    } finally {
      forgetting = false;
    }
  }

  function backToList() {
    password = '';
    screen = 'list';
  }

  onMount(() => {
    look();
    if (!setup) return;
    // A cable plugged in while this screen is up skips the step.
    const timer = setInterval(async () => {
      if (screen !== 'list') return;
      try {
        const now = await getNetwork();
        if (now.connected) ondone(now);
      } catch {
        // The next check tries again.
      }
    }, 5000);
    return () => clearInterval(timer);
  });
</script>

{#if screen === 'list'}
  <Flow
    brand={setup}
    {where}
    onback={setup ? null : onback}
    title={setup ? 'Connect to Wi-Fi' : 'Wi-Fi'}
    lead={setup
      ? 'openCal needs the internet to bring in your calendars and set the clock. Pick your home network.'
      : settingsLead(network)}
  >
    {#snippet hint()}
      {#if setup}
        <Icon name="share link" size={20} />Using a network cable? This step skips itself once the cable is in.
      {/if}
    {/snippet}
    {#snippet actions()}
      {#if setup && onskip}
        <button class="pill-button" onclick={onskip}>Skip for now</button>
      {:else if !setup && network?.connected === 'wifi' && network.network}
        <button class="pill-button" disabled={forgetting} onclick={forget}>Forget {network.network}</button>
      {/if}
    {/snippet}

    <div class="list-head">
      <span class="field-label">Networks nearby</span>
      <button class="pill-button look" disabled={looking} onclick={look}>
        <span class:spin={looking}><Icon name="sync" size={22} /></span>Look again
      </button>
    </div>
    {#if listProblem}<p class="problem-text" role="alert">{listProblem}</p>{/if}
    {#each networks as row (row.ssid)}
      <button class="network" class:current={row.connected} onclick={() => pick(row)} aria-label="{row.ssid}{row.connected ? ', connected' : ''}">
        <WifiBars bars={row.bars} />
        <span class="ssid">{row.ssid}</span>
        {#if row.connected}
          <span class="connected"><Icon name="done" size={18} />Connected</span>
        {:else}
          <span class="lock">
            {#if row.secure}<Icon name="private" size={16} />Password{:else}Open{/if}
          </span>
          <span class="chevron"><Icon name="forward" size={22} /></span>
        {/if}
      </button>
    {:else}
      {#if !looking && !listProblem}<p class="setting-hint empty">No networks found. Move closer to the router and look again.</p>{/if}
    {/each}
    <button class="network other" onclick={other}>
      <Icon name="add" />
      <span class="ssid">Other network</span>
      <span class="lock">Type its name</span>
    </button>
  </Flow>
{:else if screen === 'password'}
  <Flow
    {where}
    onback={backToList}
    title={chosen.hidden ? 'Join another network' : `Password for ${chosen.ssid}`}
    lead={chosen.hidden
      ? 'Type the network’s name and password exactly as they are on your router.'
      : 'It’s often on a sticker on your router. Letters and numbers must match exactly.'}
  >
    <form class="password-form" onsubmit={submit}>
      {#if chosen.hidden}
        <div class="field">
          <label class="field-label" for="wifi-name">Network name</label>
          <input id="wifi-name" class="field-input" maxlength="32" autocomplete="off" autocapitalize="off" spellcheck="false" bind:value={ssidText} />
        </div>
      {:else}
        <div class="chosen"><WifiBars bars={4} />{chosen.ssid}</div>
      {/if}
      <div class="field">
        <label class="field-label" for="wifi-password">Wi-Fi password</label>
        <div class="secret">
          <input
            id="wifi-password"
            class="field-input"
            type={showPassword ? 'text' : 'password'}
            maxlength="63"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            data-keyboard-action="Connect"
            bind:value={password}
          />
          <button type="button" class="show" onpointerdown={(e) => e.preventDefault()} onclick={() => (showPassword = !showPassword)}>
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
      </div>
      <div class="hint-line"><Icon name="private" size={18} />Saved on this device so the wall can reconnect after a power cut.</div>
      {#if !keyboardState.up}
        <button class="pill-button primary connect" type="submit" disabled={chosen.hidden && !ssidText.trim()}>Connect</button>
      {/if}
    </form>
  </Flow>
{:else}
  <Flow
    {where}
    onback={backToList}
    title={screen === 'failed' ? `Couldn’t connect to ${name}` : `Connecting to ${name}`}
    lead={screen === 'failed' ? failed.lead : 'This takes a few seconds. The next step opens by itself.'}
  >
    {#snippet actions()}
      {#if screen === 'failed'}
        {#if failed.retry}<button class="pill-button primary" onclick={retry}>{failed.retry}</button>{/if}
        <button class="pill-button" onclick={backToList}>Other networks</button>
      {/if}
    {/snippet}
    <Steps steps={rows} />
  </Flow>
{/if}

<style>
  .list-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    padding-left: 4px;
  }

  .look .spin {
    display: grid;
    animation: spin 1s linear infinite;
  }

  .look span {
    display: grid;
  }

  @keyframes spin {
    to {
      rotate: -360deg;
    }
  }

  .network {
    flex: none;
    display: flex;
    align-items: center;
    gap: 18px;
    min-height: 72px;
    padding: 0 20px;
    border-radius: 16px;
    background: var(--theme-surface);
    text-align: left;
    transition: scale 100ms;
  }

  .network:active:not(.current) {
    scale: 0.98;
  }

  .network.current {
    cursor: default;
  }

  .network.other {
    background: var(--theme-raised);
  }

  .ssid {
    flex: 1;
    min-width: 0;
    font-size: 19px;
    font-weight: 800;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .lock,
  .connected {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .connected {
    color: var(--theme-success);
  }

  .chevron {
    color: var(--theme-muted);
  }

  .empty {
    margin: 12px 4px;
  }

  .password-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .chosen {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 19px;
    font-weight: 800;
  }

  .secret {
    position: relative;
  }

  .secret .field-input {
    padding-right: 96px;
  }

  .show {
    position: absolute;
    right: 8px;
    top: 50%;
    translate: 0 -50%;
    height: 44px;
    padding: 0 16px;
    border-radius: 999px;
    background: var(--theme-raised);
    font-size: 14px;
    font-weight: 800;
  }

  .hint-line {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 14px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .connect {
    align-self: flex-start;
  }

  .problem-text {
    margin: 0 4px;
  }

  @media (prefers-reduced-motion: reduce) {
    .look .spin {
      animation: none;
    }
  }
</style>
