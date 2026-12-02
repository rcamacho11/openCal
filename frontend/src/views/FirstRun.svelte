<script>
  // First run (Figma "Start / 2 first run"): no calendars yet, so the wall offers three ways in.
  // No sync status, since nothing syncs yet. With no network at all (Figma "Start / first run
  // offline") only a file from a USB stick works, so that is the way in, with Connect to Wi-Fi
  // under it.
  import Icon from '../components/Icon.svelte';
  import { clockParts, longDate } from '../lib/clock.js';
  import { offline } from '../lib/wifi.js';

  let { now, network = null, onsharelink, onsignin = null, onimport = null, onwifi = null } = $props();

  let clock = $derived(clockParts(now));
  let noNetwork = $derived(offline(network));

  let choices = $derived(noNetwork ? [
    { icon: 'list', title: 'Import a calendar file', note: 'Copy events from a file on a USB stick.', first: true, go: onimport }
  ] : [
    {
      icon: 'private',
      title: 'Sign in to your calendar',
      note: 'Proton, Google, Outlook or iCloud. See and edit your events.',
      first: true,
      go: onsignin
    },
    {
      icon: 'share link',
      title: 'Paste a share link',
      note: 'Show a calendar from Proton, Google or another app. Read only.',
      go: onsharelink
    },
    { icon: 'list', title: 'Import a calendar file', note: 'Copy events from a file on a USB stick.', go: onimport }
  ]);
</script>

<div class="first-run">
  <div class="top">
    <div class="brand">
      <span class="app-icon" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24">
          <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" />
          <path d="M12 4 A8 8 0 0 0 12 20 Z" fill="currentColor" />
        </svg>
      </span>
      <span class="name">openCal</span>
    </div>
    <div class="time">
      <span class="date">{longDate(now)}</span>
      <span class="clock">{clock.time} {clock.ampm}</span>
    </div>
  </div>

  <div class="body">
    <div class="welcome">
      <h1>Let’s add your first calendar</h1>
      <p class="lead">
        openCal puts everyone’s events on this screen, one color per person. Start with one calendar. You can add
        people and more calendars in Settings at any time.
      </p>
      <div class="privacy"><Icon name="private" size={20} />openCal keeps your events on this device only.</div>
    </div>

    <div class="choices">
      {#each choices as choice (choice.title)}
        <button class="choice" disabled={!choice.go} onclick={() => choice.go?.()}>
          <span class="choice-icon" class:first={choice.first}><Icon name={choice.icon} size={26} /></span>
          <span class="words">
            <span class="title">{choice.title}</span>
            <span class="note">{choice.note}</span>
          </span>
          <span class="chevron"><Icon name="forward" /></span>
        </button>
      {/each}
      {#if noNetwork}
        <div class="no-wifi">
          <Icon name="wifi" />
          <span class="no-wifi-words">No Wi-Fi yet. Connect to sign in or add share links.</span>
          {#if onwifi}<button class="pill-button" onclick={onwifi}>Connect to Wi-Fi</button>{/if}
        </div>
      {/if}
    </div>
  </div>
</div>

<style>
  .first-run {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
  }

  .brand {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .app-icon {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 10px;
    background: var(--theme-accent);
    color: var(--theme-on-accent);
  }

  .name {
    font-size: 24px;
    font-weight: 800;
  }

  .time {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .date {
    font-size: 18px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .clock {
    font-size: 24px;
    font-weight: 800;
  }

  .body {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 72px;
    padding: 0 12px 0 40px;
  }

  .welcome {
    flex: none;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  h1 {
    margin: 0;
    font-size: 40px;
    font-weight: 800;
  }

  .lead {
    width: 420px;
    margin: 0;
    font-size: 18px;
    line-height: 28px;
    color: var(--theme-muted);
  }

  .privacy {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 4px;
    font-size: 15px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .choices {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .choice {
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 18px 20px;
    border-radius: 20px;
    background: var(--theme-surface);
    text-align: left;
    transition: scale 100ms;
  }

  .choice:active:not(:disabled) {
    scale: 0.98;
  }

  .choice:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .choice-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    border-radius: 50%;
    background: var(--theme-raised);
  }

  .choice-icon.first {
    background: var(--theme-accent);
    color: var(--theme-on-accent);
  }

  .words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .title {
    font-size: 20px;
    font-weight: 800;
  }

  .note {
    font-size: 15px;
    font-weight: 700;
    color: var(--theme-muted);
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }

  .chevron {
    flex: none;
    color: var(--theme-muted);
  }

  .no-wifi {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 4px 8px 0 20px;
    color: var(--theme-muted);
  }

  .no-wifi-words {
    flex: 1;
    font-size: 15px;
    font-weight: 700;
  }
</style>
