<script>
  // The header from the week view frame: clock, today's date and sync status on the left,
  // search, the view switch, theme and settings buttons on the right. While searching, the search
  // button grows leftwards into a pill with the field and a close button, and the rest stays put
  // (Figma "Search"). The theme button goes round Auto, Light and Dark, and shows the one in use. When a calendar can't be reached, tapping the date
  // and status opens settings (docs/ui-ux.md, States).
  import Icon from './Icon.svelte';
  import SyncStatus from './SyncStatus.svelte';
  import { clockParts, longDate } from '../lib/clock.js';
  import { VIEWS, prefersReducedMotion, thumbTransition, viewStep } from '../lib/viewSlide.js';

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

  // The view switch's thumb sits behind the chosen word, placed by its left and right edges.
  // Picking another view stretches it toward the new word, which the leading edge reaches first
  // (Figma "Main view / 6 view switch motion").
  let viewSwitch = $state();
  let segments = $state({});
  let edges = $state(null);
  let step = $state(0);
  let shown = view;

  function measure() {
    const el = segments[view];
    if (!el || !viewSwitch) return;
    edges = { left: el.offsetLeft, right: viewSwitch.clientWidth - el.offsetLeft - el.offsetWidth };
  }

  $effect(() => {
    step = viewStep(shown, view);
    shown = view;
    measure();
  });

  // Once the font has loaded the words have their real widths. Put the thumb there at once.
  $effect(() => {
    document.fonts?.ready.then(() => {
      step = 0;
      measure();
    });
  });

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

  <div class="tools">
    <div class="search" class:open={searching}>
      {#if searching}
        <span class="search-icon"><Icon name="search" size={22} /></span>
        <input
          type="text"
          aria-label="Search"
          placeholder="Search events, people, places"
          maxlength="100"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          enterkeyhint="done"
          bind:value={query}
          use:focus
        />
        <button class="close" aria-label="Close search" onclick={onclosesearch}>
          <span class="close-circle"><Icon name="close" size={18} /></span>
        </button>
      {:else}
        <button class="search-button" aria-label="Search" onclick={onsearch}><Icon name="search" /></button>
      {/if}
    </div>
    <div class="view-switch" role="group" aria-label="View" bind:this={viewSwitch}>
      {#if edges}
        <span
          class="thumb"
          style:left="{edges.left}px"
          style:right="{edges.right}px"
          style:transition={thumbTransition(step, prefersReducedMotion())}
        ></span>
      {/if}
      {#each VIEWS as label}
        <button
          bind:this={segments[label]}
          class:on={label === view}
          aria-pressed={label === view}
          onclick={() => onview?.(label)}>{label}</button
        >
      {/each}
    </div>
    <button class="icon-button" aria-label={themeButton[1]} onclick={ontheme}><Icon name={themeButton[0]} /></button>
    <button class="icon-button" aria-label="Settings" onclick={onsettings}><Icon name="settings" /></button>
  </div>
</header>

<style>
  header {
    display: flex;
    align-items: center;
    gap: 24px;
  }

  .clock-and-date {
    flex: none;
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
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    justify-content: flex-end;
    gap: 12px;
  }

  .view-switch {
    position: relative;
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: 999px;
    background: var(--theme-raised);
  }

  .thumb {
    position: absolute;
    top: 4px;
    bottom: 4px;
    border-radius: 999px;
    background: var(--theme-surface);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }

  .view-switch button {
    position: relative;
    height: 44px;
    padding: 0 18px;
    border-radius: 999px;
    font-size: 15px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .view-switch button.on {
    color: var(--theme-text);
  }

  /* The search button and the pill are one element, so it grows from the button's place. */
  .search {
    flex: 0 0 52px;
    min-width: 52px;
    height: 52px;
    display: flex;
    align-items: center;
    gap: 12px;
    border-radius: 26px;
    background: var(--theme-raised);
    overflow: hidden;
    transition:
      flex-grow 250ms ease-out,
      background-color 250ms ease-out;
  }

  .search.open {
    flex-grow: 1;
    padding: 0 2px 0 18px;
    background: var(--theme-surface);
    box-shadow: inset 0 0 0 2px var(--theme-accent);
  }

  .search-button {
    flex: none;
    width: 52px;
    height: 52px;
    display: grid;
    place-items: center;
  }

  .search-icon {
    display: flex;
    color: var(--theme-muted);
  }

  .search input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: none;
    background: none;
    font: inherit;
    font-size: 18px;
    font-weight: 700;
    color: var(--theme-text);
    caret-color: var(--theme-accent);
  }

  .search input::placeholder {
    color: var(--theme-muted);
  }

  /* 48 px to tap, 36 px to see. */
  .close {
    flex: none;
    width: 48px;
    height: 48px;
    display: grid;
    place-items: center;
  }

  .close-circle {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--theme-raised);
  }

  @media (prefers-reduced-motion: reduce) {
    .search {
      transition: none;
    }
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
