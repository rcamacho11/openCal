<script>
  // Settings, opened from the gear in the header. V1 has no LAN admin page, so everything an
  // admin needs is here on the wall. Two tabs share one top bar: back, the title, the tabs and
  // Sync now, which is the only sync status here. Adding a calendar (sign in, a share link or a
  // file from a USB stick), replacing a link, reconnecting an account and changing the Wi-Fi each
  // take over the whole screen.
  import Icon from '../components/Icon.svelte';
  import Segmented from '../components/Segmented.svelte';
  import { fade } from 'svelte/transition';
  import { listStep, slidePane } from '../lib/viewSlide.js';
  import AddCalendar from './AddCalendar.svelte';
  import AddShareLink from './AddShareLink.svelte';
  import Device from './Device.svelte';
  import ImportFile from './ImportFile.svelte';
  import PeopleAndCalendars from './PeopleAndCalendars.svelte';
  import SignIn from './SignIn.svelte';
  import WifiSetup from './WifiSetup.svelte';
  import LocationSetup from './LocationSetup.svelte';
  import { onMount } from 'svelte';
  import { getLocation } from '../lib/api.js';

  // tab: 'people' or 'device'. selected: the person shown on the people tab.
  // onsyncnow() wakes the sync and resolves true once it has finished. onchanged() fetches people and sources again.
  // onsavesettings(next) saves device settings. network: GET /api/network, and onnetwork(next)
  // hands back a newer one after a Wi-Fi change. onlocation(result) hands back each saved
  // PUT /api/location answer.
  let {
    tab = $bindable('people'),
    selected = $bindable(),
    people,
    sources,
    accounts,
    settings,
    theme,
    now,
    network = null,
    onback,
    onsyncnow,
    onchanged,
    onsavesettings,
    onnetwork = () => {},
    onlocation = () => {}
  } = $props();

  // The saved town from GET /api/location, for the Location row. Null for typed coordinates.
  let place = $state(null);

  async function loadPlace() {
    try {
      place = (await getLocation()).place;
    } catch {
      // The row falls back to the coordinates.
    }
  }

  onMount(loadPlace);

  function locationSaved(result) {
    place = result.place;
    onlocation(result);
  }

  // A screen over the tabs, or null for the tabs: { kind: 'add' | 'link' | 'import' | 'signin',
  // personId }, { kind: 'replace', source }, { kind: 'reconnect', account }, { kind: 'wifi' } or
  // { kind: 'location' }.
  let flow = $state(null);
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
    ['device', 'Device']
  ];

  // Which way the last tab change went: 1 to Device, -1 back to People and calendars. The
  // panel slides that way (lib/viewSlide.js).
  let tabDir = 0;
  const tabDirection = () => tabDir;

  function pickTab(next) {
    tabDir = listStep(
      TABS.map(([key]) => key),
      tab,
      next
    );
    tab = next;
  }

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
    flow = null;
    if (source?.person_id !== undefined) selected = source.person_id;
    await onchanged();
  }

  const close = () => (flow = null);
  // Back from a way to add a calendar goes to the list of ways.
  const backToAdd = () => (flow = { kind: 'add', personId: flow.personId });
  let flowPerson = $derived(people.find((p) => p.id === flow?.personId) ?? null);
</script>

{#if flow?.kind === 'add'}
  <AddCalendar
    person={flowPerson}
    onsignin={() => (flow = { kind: 'signin', personId: flow.personId })}
    onsharelink={() => (flow = { kind: 'link', personId: flow.personId })}
    onimport={() => (flow = { kind: 'import', personId: flow.personId })}
    onback={close}
    onclose={close}
  />
{:else if flow?.kind === 'link' || flow?.kind === 'replace'}
  <AddShareLink
    {people}
    personId={flow.personId ?? null}
    replacing={flow.source ?? null}
    onclose={flow.kind === 'link' ? backToAdd : close}
    ondone={linked}
  />
{:else if flow?.kind === 'import'}
  <ImportFile {people} personId={flow.personId} onback={backToAdd} onclose={close} ondone={linked} />
{:else if flow?.kind === 'signin' || flow?.kind === 'reconnect'}
  <SignIn
    {people}
    {sources}
    personId={flow.personId ?? null}
    account={flow.account ?? null}
    onsharelink={() => (flow = { kind: 'link', personId: flow.personId })}
    onback={flow.kind === 'signin' ? backToAdd : close}
    onclose={close}
    ondone={(added) => linked(added[0])}
  />
{:else if flow?.kind === 'location'}
  <LocationSetup
    mode="settings"
    {settings}
    {place}
    {network}
    onsaved={locationSaved}
    onback={() => ((flow = null), (tab = 'device'))}
    ondone={() => ((flow = null), (tab = 'device'))}
  />
{:else if flow?.kind === 'wifi'}
  <WifiSetup mode="settings" {network} onback={() => ((flow = null), (tab = 'device'))} ondone={onnetwork} />
{:else}
  <div class="settings">
    <div class="top-bar">
      <div class="top-left">
        <button class="round-button" aria-label="Back to the calendar" onclick={onback}><Icon name="back" /></button>
        <h1>Settings</h1>
        <Segmented label="Settings" choices={TABS} value={tab} onchange={pickTab} />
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

    <!-- Switching tabs slides the panel like Day, Week and Month (Figma "Settings / 10 tab slide"). -->
    <div class="panes">
      {#key tab}
        <div class="pane" in:slidePane={{ step: tabDirection }} out:slidePane={{ step: tabDirection, out: true }}>
          {#if tab === 'device'}
            {#if settings}
              <Device
                {settings}
                {theme}
                {network}
                {now}
                {place}
                onsave={onsavesettings}
                onwifi={() => (flow = { kind: 'wifi' })}
                onlocation={() => (flow = { kind: 'location' })}
              />
            {/if}
          {:else}
            <PeopleAndCalendars
              {people}
              {sources}
              {accounts}
              {now}
              bind:selected
              {onchanged}
              onaddcalendar={(personId) => (flow = { kind: 'add', personId })}
              onreplacelink={(source) => (flow = { kind: 'replace', source })}
              onreconnect={(account) => (flow = { kind: 'reconnect', account })}
            />
          {/if}
        </div>
      {/key}
    </div>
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

  /* The old and new panels share one cell while they pass, and nothing shows outside it. */
  .panes {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template: minmax(0, 1fr) / minmax(0, 1fr);
    overflow: hidden;
  }

  .pane {
    grid-area: 1 / 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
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
