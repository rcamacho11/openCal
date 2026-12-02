<script>
  // The header from the week view frame: clock, today's date and sync status on the left,
  // search, the view switch, theme and settings buttons on the right. While searching, those
  // tools become the search field and a close button (Figma "Search"). The theme button goes round Auto,
  // Light and Dark, and shows the one in use. When a calendar can't be reached, tapping the date
  // and status opens settings (docs/ui-ux.md, States).
  import Icon from './Icon.svelte';
  import SyncStatus from './SyncStatus.svelte';
  import { clockParts, longDate } from '../lib/clock.js';

  let {
    now,
    sync,
    view = 'Week',
    themeMode = 'auto',
    searching = false,
    query = $bindable(''),
    onview,
    ontheme,
    onsettings,
    onstatus,
    onsearch,
    onclosesearch
  } = $props();

  // The field takes the focus when it appears, which brings up the keyboard.
  function focus(el) {
    el.focus();
  }

  let clock = $derived(clockParts(now));

  const THEME = {
    auto: ['auto theme', 'Theme: Auto'],
    light: ['light', 'Theme: Light'],
    dark: ['dark', 'Theme: Dark']
  };
  let themeButton = $derived(THEME[themeMode] ?? THEME.auto);
</script>

<header>
  <div class="clock-and-date">
    <div class="clock">
      <span class="time">{clock.time}</span>
      <span class="ampm">{clock.ampm}</span>
    </div>
    {#if sync.chevron}
      <button class="date-and-sync" onclick={onstatus}>
        <div class="date">{longDate(now)}</div>
        <SyncStatus {...sync} />
      </button>
    {:else}
      <div class="date-and-sync">
        <div class="date">{longDate(now)}</div>
        <SyncStatus {...sync} />
      </div>
    {/if}
  </div>

  {#if searching}
    <div class="search-field">
      <Icon name="search" />
      <input
        type="text"
        aria-label="Search"
        placeholder="Search events, people, places or days"
        maxlength="100"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        enterkeyhint="done"
        bind:value={query}
        use:focus
      />
    </div>
    <button class="icon-button" aria-label="Close search" onclick={onclosesearch}><Icon name="close" /></button>
  {:else}
    <div class="tools">
      <button class="icon-button" aria-label="Search" onclick={onsearch}><Icon name="search" /></button>
      <div class="view-switch" role="group" aria-label="View">
        {#each ['Day', 'Week', 'Month'] as label}
          <button
            class:on={label === view}
            aria-pressed={label === view}
            onclick={() => onview?.(label)}>{label}</button
          >
        {/each}
      </div>
      <button class="icon-button" aria-label={themeButton[1]} onclick={ontheme}><Icon name={themeButton[0]} /></button>
      <button class="icon-button" aria-label="Settings" onclick={onsettings}><Icon name="settings" /></button>
    </div>
  {/if}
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
    text-align: left;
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

  .view-switch button.on {
    background: var(--theme-surface);
    color: var(--theme-text);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }

  header:has(.search-field) {
    gap: 24px;
  }

  .search-field {
    flex: 1;
    min-width: 0;
    height: 56px;
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 0 18px;
    border-radius: 14px;
    background: var(--theme-surface);
    box-shadow: inset 0 0 0 2px var(--theme-accent);
    color: var(--theme-muted);
  }

  .search-field input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: none;
    background: none;
    font: inherit;
    font-size: 20px;
    font-weight: 700;
    color: var(--theme-text);
    caret-color: var(--theme-accent);
  }

  .search-field input::placeholder {
    color: var(--theme-muted);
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
