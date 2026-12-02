<script>
  // Settings, opened from the gear in the header. V1 has no LAN admin page, so everything an
  // admin needs is here on the wall. Two tabs share one top bar: back, the title, the tabs, the
  // sync status and Sync now. Adding or replacing a share link takes over the whole screen.
  import Icon from '../components/Icon.svelte';
  import Segmented from '../components/Segmented.svelte';
  import SyncStatus from '../components/SyncStatus.svelte';
  import AddShareLink from './AddShareLink.svelte';
  import Display from './Display.svelte';
  import PeopleAndCalendars from './PeopleAndCalendars.svelte';

  // tab: 'people' or 'display'. selected: the person shown on the people tab.
  // onsyncnow() wakes the sync. onchanged() fetches people and sources again.
  // onsavesettings(next) saves display settings.
  let {
    tab = $bindable('people'),
    selected = $bindable(),
    sync,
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
  let syncing = $state(false);

  const TABS = [
    ['people', 'People and calendars'],
    ['display', 'Display']
  ];

  async function syncNow() {
    syncing = true;
    try {
      await onsyncnow();
    } finally {
      syncing = false;
    }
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
        <SyncStatus {...sync} chevron={false} />
        <button class="pill-button" disabled={syncing} onclick={syncNow}><Icon name="sync" size={22} />Sync now</button>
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

  h1 {
    margin: 0 24px 0 0;
    font-size: 28px;
    font-weight: 800;
  }
</style>
