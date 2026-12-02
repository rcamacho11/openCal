<script>
  // The header from the week view frame: clock, today's date and sync status on the left,
  // the view switch, theme and settings buttons on the right. Month stays off until the month
  // view is built (step 19). The two buttons are wired up with settings (step 21).
  import Icon from './Icon.svelte';
  import SyncStatus from './SyncStatus.svelte';
  import { clockParts, longDate } from '../lib/clock.js';

  let { now, sync, view = 'Week', onview } = $props();

  const READY = ['Day', 'Week'];

  let clock = $derived(clockParts(now));
</script>

<header>
  <div class="clock-and-date">
    <div class="clock">
      <span class="time">{clock.time}</span>
      <span class="ampm">{clock.ampm}</span>
    </div>
    <div class="date-and-sync">
      <div class="date">{longDate(now)}</div>
      <SyncStatus {...sync} />
    </div>
  </div>

  <div class="tools">
    <div class="view-switch" role="group" aria-label="View">
      {#each ['Day', 'Week', 'Month'] as label}
        <button
          class:on={label === view}
          aria-pressed={label === view}
          disabled={!READY.includes(label)}
          onclick={() => onview?.(label)}>{label}</button
        >
      {/each}
    </div>
    <button class="icon-button" aria-label="Theme"><Icon name="auto theme" /></button>
    <button class="icon-button" aria-label="Settings"><Icon name="settings" /></button>
  </div>
</header>

<style>
  header {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .clock-and-date {
    display: flex;
    align-items: center;
    gap: 20px;
  }

  .clock {
    display: flex;
    align-items: baseline;
    gap: 6px;
    font-weight: 800;
  }

  .time {
    font-size: 56px;
  }

  .ampm {
    font-size: 20px;
    color: var(--theme-muted);
  }

  .date-and-sync {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .date {
    font-size: 20px;
    font-weight: 800;
  }

  .tools {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .view-switch {
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: 999px;
    background: var(--theme-raised);
  }

  .view-switch button {
    height: 44px;
    padding: 0 18px;
    border-radius: 999px;
    font-size: 15px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .view-switch button:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .view-switch button.on {
    background: var(--theme-surface);
    color: var(--theme-text);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }

  .icon-button {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    background: var(--theme-raised);
    color: var(--theme-text);
  }
</style>
