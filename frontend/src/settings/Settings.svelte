<script>
  // Settings, opened from the gear in the header. V1 has no LAN admin page, so everything an
  // admin needs is here on the wall. Two tabs share one top bar: back, the title, the tabs and
  // Sync now, which is the only sync status here. Adding or replacing a share link takes over the whole screen.
  import Icon from '../components/Icon.svelte';
  import Segmented from '../components/Segmented.svelte';
  import { fade } from 'svelte/transition';
  import AddShareLink from './AddShareLink.svelte';
  import Display from './Display.svelte';
  import PeopleAndCalendars from './PeopleAndCalendars.svelte';

  // tab: 'people' or 'display'. selected: the person shown on the people tab.
  // onsyncnow() wakes the sync and resolves true once it has finished. onchanged() fetches people and sources again.
  // onsavesettings(next) saves display settings.
  let {
    tab = $bindable('people'),
    selected = $bindable(),
    people,
    sources,
    accounts,
    settings,
    theme,
    now,
    onback,
    onsyncnow,
    onchanged,
    onsavesettings
  } = $props();

  // { personId } to add a link, or { replacing: source } to replace one. Null shows the tabs.
  let linking = $state(null);
  // The Sync now button says what it is doing: 'idle', 'syncing' while the arrows spin, then
  // 'done' with a check for DONE_MS before it goes back to idle (Figma, Settings / 8 sync button).
  let syncButton = $state('idle');
  const DONE_MS = 2000;
  // The words and icon fade from one state to the next, unless motion is turned down.
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const FADE = { duration: still ? 0 : 150 };
  const SYNC_BUTTON = {
    idle: { icon: 'sync', words: 'Sync now' },
    syncing: { icon: 'sync', words: 'Syncing…' },
    done: { icon: 'done', words: 'Synced' }
  };

  const TABS = [
    ['people', 'People and calendars'],
    ['display', 'Display']
  ];

  async function syncNow() {
    if (syncButton !== 'idle') return;
    syncButton = 'syncing';
    let finished = false;
    try {
      finished = await onsyncnow();
    } catch {
      // Back to Sync now, so it can be tried again.
    }
    if (!finished) {
      syncButton = 'idle';
      return;
    }
    syncButton = 'done';
    setTimeout(() => (syncButton = 'idle'), DONE_MS);
  }

  async function linked(source) {
    linking = null;
    if (source?.person_id !== undefined) selected = source.person_id;
    await onchanged();
  }
</script>

{#if linking}
  <AddShareLink
    {people}
    personId={linking.personId}
    replacing={linking.replacing ?? null}
    onclose={() => (linking = null)}
    ondone={linked}
  />
{:else}
  <div class="settings">
    <div class="top-bar">
      <div class="top-left">
        <button class="round-button" aria-label="Back to the calendar" onclick={onback}><Icon name="back" /></button>
        <h1>Settings</h1>
        <Segmented label="Settings" choices={TABS} value={tab} onchange={(next) => (tab = next)} />
      </div>
      <div class="top-right">
        <button class="pill-button sync-button {syncButton}" aria-busy={syncButton === 'syncing'} onclick={syncNow}>
          {#key syncButton}
            <span class="sync-face" aria-live="polite" in:fade={FADE} out:fade={FADE}>
              <span class="sync-icon"><Icon name={SYNC_BUTTON[syncButton].icon} size={22} /></span>
              {SYNC_BUTTON[syncButton].words}
            </span>
          {/key}
        </button>
      </div>
    </div>

    {#if tab === 'display'}
      {#if settings}
        <Display {settings} {theme} onsave={onsavesettings} />
      {/if}
    {:else}
      <PeopleAndCalendars
        {people}
        {sources}
        {accounts}
        {now}
        bind:selected
        {onchanged}
        onaddcalendar={(personId) => (linking = { personId })}
        onreplacelink={(source) => (linking = { replacing: source })}
      />
    {/if}
  </div>
{/if}

<style>
  .settings {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .top-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .top-left,
  .top-right {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  /* One width for every state, so the bar does not jump as the words change. */
  .sync-button {
    display: grid;
    width: 172px;
    padding: 0;
  }

  /* The old and new faces sit in the same cell, so one fades out as the next fades in. */
  .sync-face {
    grid-area: 1 / 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
  }

  .sync-icon {
    display: grid;
  }

  .sync-button.syncing .sync-icon {
    animation: spin 1s linear infinite;
  }

  .sync-button.done .sync-icon {
    color: var(--theme-success);
  }

  @keyframes spin {
    to {
      rotate: -360deg;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sync-button.syncing .sync-icon {
      animation: none;
    }
  }

  h1 {
    margin: 0 24px 0 0;
    font-size: 28px;
    font-weight: 800;
  }
</style>
