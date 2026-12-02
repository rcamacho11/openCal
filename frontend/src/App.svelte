<script>
  // The shell every view sits inside: header, toolbar, polling of status and theme, the clock,
  // the idle return to today, search, the settings screen, the first run screen, and the
  // on-screen keyboard every text field types with.
  import { onMount } from 'svelte';
  import Header from './components/Header.svelte';
  import Toolbar from './components/Toolbar.svelte';
  import EventDetails from './components/EventDetails.svelte';
  import AddButton from './components/AddButton.svelte';
  import EventEditor from './components/EventEditor.svelte';
  import ScopeDialog from './components/ScopeDialog.svelte';
  import Keyboard from './components/Keyboard.svelte';
  import SearchResults from './components/SearchResults.svelte';
  import DayView from './views/DayView.svelte';
  import MonthView from './views/MonthView.svelte';
  import WeekView from './views/WeekView.svelte';
  import FirstRun from './views/FirstRun.svelte';
  import AddShareLink from './settings/AddShareLink.svelte';
  import ImportFile from './settings/ImportFile.svelte';
  import SignIn from './settings/SignIn.svelte';
  import Settings from './settings/Settings.svelte';
  import WifiSetup from './settings/WifiSetup.svelte';
  import LocationSetup from './settings/LocationSetup.svelte';
  import {
    deleteEvent,
    getAccounts,
    getNetwork,
    getPeople,
    getSettings,
    getSources,
    getStatus,
    getTheme,
    poll,
    saveSettings,
    setPersonVisible,
    syncNow,
    STATUS_EVERY_MS,
    THEME_EVERY_MS
  } from './lib/api.js';
  import { msToNextMinute } from './lib/clock.js';
  import { watchIdle } from './lib/idle.js';
  import { addDays, addMonths, monthRange, parseDay, startOfDay, SUNDAY, weekRange } from './lib/dates.js';
  import { clearFound, showFound } from './lib/found.svelte.js';
  import { eventDay, FOUND_MS } from './lib/search.js';
  import { hiddenIds, withVisible } from './lib/people.js';
  import { nextThemeMode } from './lib/settings.js';
  import { syncStatus, waitForSync } from './lib/syncStatus.js';
  import { applyTheme } from './lib/theme.js';
  import { dayTitle } from './lib/day.js';
  import { addDay, canChangeOne, deleteFailure, onlyThisLabel, serviceName, waitForVersion, writableCalendars } from './lib/editor.js';
  import { monthTitle } from './lib/month.js';
  import { rangeTitle } from './lib/week.js';
  import { slidePane, viewStep } from './lib/viewSlide.js';
  import { needsWifiSetup } from './lib/wifi.js';
  import { needsLocationSetup } from './lib/location.js';

  let now = $state(new Date());
  let online = $state(true);
  let status = $state(null);
  let sources = $state([]);
  let refreshMinutes = $state(5);
  let weekStart = $state(SUNDAY);
  let people = $state([]);
  // GET /api/settings and /api/theme as they last came back, for the display settings.
  let settings = $state(null);
  let theme = $state(null);
  let accounts = $state([]);

  // True once /api/sources has answered, so first run never flashes while it loads.
  let sourcesKnown = $state(false);
  // With no calendars at all, the wall shows first run instead of an empty week.
  let firstRun = $derived(sourcesKnown && sources.length === 0);
  // GET /api/network. On first run with no network, Connect to Wi-Fi comes before anything else,
  // unless Skip for now was tapped.
  let network = $state(null);
  let wifiSkipped = $state(false);
  let wifiFirst = $derived(needsWifiSetup({ network, sourcesKnown, sources, skipped: wifiSkipped }));
  // After Wi-Fi, first run asks for the location when none is set. Decided once, as soon as the
  // calendars and settings are known, so the step stays up while it saves the place it found.
  let locationAsk = $state(null);
  $effect(() => {
    if (locationAsk === null && sourcesKnown && settings) {
      locationAsk = needsLocationSetup({ firstRun, settings, skipped: false });
    }
  });

  // 'calendar', 'settings', or a first run screen: 'first-link', 'first-signin', 'first-import'
  // or 'first-wifi' (Connect to Wi-Fi after Skip for now).
  // settingsTab and settingsPerson keep the settings screen's place.
  let screen = $state('calendar');
  let settingsTab = $state('people');
  let settingsPerson = $state(undefined);

  // 'Day', 'Week' or 'Month', from the view switch.
  let view = $state('Week');
  // Which way the last view change went: 1 to a later view, -1 to an earlier one. The calendar
  // and its title slide that way (lib/viewSlide.js).
  let viewDir = 0;
  const viewDirection = () => viewDir;

  function setView(next) {
    viewDir = viewStep(view, next);
    view = next;
  }
  // The day on screen, or any day in the week or month on screen. Arrows and swipes move it a
  // day, a week or a month, "Today" brings it back.
  let anchor = $state(new Date());
  // The event whose details sheet is open, or null.
  let picked = $state(null);
  // The editor while it is open: { event } to change one, or { day } to add one there, with
  // `origin` when the + button opened it.
  let editing = $state(null);
  // The event the delete confirm asks about, and the plain message if deleting failed.
  let deleting = $state(null);
  let deleteBusy = $state(false);
  let deleteError = $state(null);
  // Calendars that can be written to. With none, the wall offers no way to add an event.
  let writable = $derived(writableCalendars(sources));
  // Search grows the search button into a pill and slides the calendar down under the results.
  let searching = $state(false);
  let query = $state('');
  // The event a search result opened. Closing its sheet outlines it on the calendar.
  let foundAfter = null;
  // The height of the space under the header, which the search panel sizes itself from.
  let stageHeight = $state(0);

  let sync = $derived(syncStatus({ online, status, sources, refreshMinutes, now }));
  let week = $derived(weekRange(anchor, weekStart));
  let month = $derived(monthRange(anchor, weekStart));
  let title = $derived(
    view === 'Day' ? dayTitle(anchor) : view === 'Month' ? monthTitle(anchor) : rangeTitle(week.days)
  );
  // Null while offline, so the view keeps its events. Coming back online fetches again.
  let version = $derived(online && status ? status.sync_version : null);
  let hidden = $derived(hiddenIds(people));

  // People are fetched again whenever sync_version changes, which a person edit also bumps.
  // A tap bumps peopleAsk too, so an answer that left before the tap can't undo it.
  let peopleAsk = 0;
  $effect(() => {
    if (version == null) return;
    const ask = ++peopleAsk;
    getPeople()
      .then((list) => {
        if (ask === peopleAsk) people = list;
      })
      .catch(() => {
        // The header shows the failure. Keep the bar as it is.
      });
  });

  // The bubble changes at once. If saving fails it goes back, since the server didn't keep it.
  async function togglePerson(person) {
    const visible = !person.visible;
    const ask = ++peopleAsk;
    people = withVisible(people, person.id, visible);
    try {
      await setPersonVisible(person.id, visible);
    } catch {
      if (ask === peopleAsk) people = withVisible(people, person.id, !visible);
    }
  }

  function move(n) {
    if (view === 'Month') anchor = addMonths(anchor, n);
    else anchor = addDays(anchor, view === 'Day' ? n : 7 * n);
  }

  // After 2 minutes with no touch: back to today, and any open sheet closes (FR-25). Settings
  // closes too, so the wall never sits on a settings screen.
  function backToToday() {
    anchor = new Date();
    picked = null;
    editing = null;
    if (!deleteBusy) deleting = null;
    screen = 'calendar';
    closeSearch();
    clearFound();
    foundAfter = null;
  }

  function openSearch() {
    picked = null;
    query = '';
    searching = true;
  }

  // The words stay while the panel slides shut, and are cleared when search opens again.
  function closeSearch() {
    searching = false;
  }

  // A result keeps the view in use, moves it to the event's day and opens its details. When the
  // sheet closes, the event is outlined for a few seconds so it is easy to spot.
  function goToEvent(event) {
    closeSearch();
    anchor = eventDay(event);
    picked = event;
    foundAfter = event.id;
  }

  function closeDetails() {
    picked = null;
    if (foundAfter != null) showFound(foundAfter, FOUND_MS);
    foundAfter = null;
  }

  // Edit and Delete in the details sheet, and a tap on a day's empty space, open the editor.
  function openEditor(next) {
    picked = null;
    foundAfter = null;
    editing = next;
  }

  // The + button: a new event on the day on screen, growing out of the button.
  function addFromButton(origin) {
    openEditor({ day: addDay(view, anchor, now, view === 'Month' ? month.days : week.days), origin });
  }

  function askDelete(event) {
    picked = null;
    foundAfter = null;
    deleteError = null;
    deleting = event;
  }

  // The screen never changes events itself after a write: it waits for the next sync_version,
  // and the views fetch again when it comes (docs/frontend.md, Editing).
  function afterWrite() {
    const before = status?.sync_version ?? null;
    waitForVersion({
      before,
      check: async () => {
        await checkStatus();
        return status;
      }
    });
  }

  function saved() {
    editing = null;
    afterWrite();
  }

  async function confirmDelete(scope) {
    const event = deleting;
    deleteBusy = true;
    deleteError = null;
    try {
      await deleteEvent(event.id, scope);
      deleting = null;
      afterWrite();
    } catch (error) {
      deleteError = deleteFailure(error);
    } finally {
      deleteBusy = false;
    }
  }

  function deleteChoices(event) {
    if (!event.repeating) return [];
    const source = sources.find((s) => s.id === event.source_id);
    const one = canChangeOne(source);
    return [
      {
        value: 'this',
        label: onlyThisLabel(event),
        hint: one ? 'The other repeats stay' : `${serviceName(source)} can only delete every repeat for now.`,
        disabled: !one
      },
      { value: 'series', label: 'Every repeat', hint: 'Every repeat, past and future' }
    ];
  }

  // The "Go to" row for a day, month or year: the view in use, moved there.
  function goToDay(answer) {
    closeSearch();
    anchor = parseDay(answer.day);
  }

  // Settings: from the gear, or from the status when a calendar can't be reached, showing the
  // person whose calendar failed.
  function openSettings(personId) {
    settingsTab = 'people';
    if (personId !== undefined) settingsPerson = personId;
    screen = 'settings';
    getAccounts()
      .then((list) => (accounts = list))
      .catch(() => {
        // Without it there is just no reconnect banner.
      });
  }

  function openFailing() {
    const failing = sources.find((s) => s.enabled && s.last_error);
    openSettings(failing ? failing.person_id ?? null : undefined);
  }

  // After a change in settings: people and sources again, and an answer that left before the
  // change can't undo it.
  async function reload() {
    const ask = ++peopleAsk;
    try {
      const [list, all] = await Promise.all([getPeople(), getSources()]);
      if (ask === peopleAsk) people = list;
      sources = all;
      sourcesKnown = true;
    } catch {
      // The next poll tries again.
    }
    // A sign-in may have reconnected an account, which takes its banner away.
    getAccounts()
      .then((list) => (accounts = list))
      .catch(() => {});
  }

  // Sync now. Resolves true once the sync it woke has finished, false if it could not be
  // asked for or took too long.
  async function syncAll() {
    const before = status?.last_sync ?? null;
    try {
      await syncNow();
    } catch {
      await checkStatus().catch(() => {});
      return false;
    }
    return waitForSync({
      before,
      check: async () => {
        await checkStatus();
        return status;
      }
    });
  }

  function useSettings(next) {
    settings = next;
    refreshMinutes = next.refresh_minutes ?? refreshMinutes;
    weekStart = next.week_start ?? weekStart;
  }

  // A saved location changes the settings, the time zone and the sun times.
  function useLocation(result) {
    useSettings(result.settings);
    checkTheme().catch(() => {});
  }

  // Saves display settings, then asks for the theme again so a change shows at once.
  async function saveDisplay(next) {
    useSettings(await saveSettings(next));
    await checkTheme().catch(() => {});
  }

  function cycleTheme() {
    if (!settings) return;
    saveDisplay({ ...settings, theme_mode: nextThemeMode(settings.theme_mode) }).catch(() => {
      // Nothing changed. The button keeps showing the mode in use.
    });
  }

  function openWeek(day) {
    anchor = day;
    setView('Week');
  }

  function openDay(day) {
    anchor = day;
    setView('Day');
  }

  async function checkStatus() {
    try {
      status = await getStatus();
      online = true;
    } catch (error) {
      online = false;
      throw error;
    }
    // Which calendars failed. If this one call fails, keep what we knew.
    sources = await getSources();
    sourcesKnown = true;
  }

  async function checkNetwork() {
    network = await getNetwork();
  }

  // A first run screen finished: back to the wall, which shows the new calendar.
  async function firstDone() {
    screen = 'calendar';
    await reload();
  }

  let themeKnown = false;
  async function checkTheme() {
    const answer = await getTheme();
    // No fade on the first answer, so a dark screen at night doesn't start light.
    applyTheme(answer.effective, { fade: themeKnown });
    themeKnown = true;
    theme = answer;
    useSettings(await getSettings());
  }

  onMount(() => {
    let clockTimer;
    function tick() {
      now = new Date();
      clockTimer = setTimeout(tick, msToNextMinute(now));
    }
    tick();
    const stopStatus = poll(checkStatus, STATUS_EVERY_MS);
    const stopTheme = poll(checkTheme, THEME_EVERY_MS);
    const stopNetwork = poll(checkNetwork, STATUS_EVERY_MS);
    const stopIdle = watchIdle(window, backToToday);
    return () => {
      clearTimeout(clockTimer);
      stopIdle();
      stopStatus();
      stopTheme();
      stopNetwork();
    };
  });
</script>

<main class:searching>
  {#if screen === 'settings'}
    <Settings
      bind:tab={settingsTab}
      bind:selected={settingsPerson}
      {people}
      {sources}
      {accounts}
      {settings}
      {theme}
      {now}
      {network}
      onnetwork={(next) => (network = next)}
      onlocation={useLocation}
      onback={() => (screen = 'calendar')}
      onsyncnow={syncAll}
      onchanged={reload}
      onsavesettings={saveDisplay}
    />
  {:else if screen === 'first-link'}
    <AddShareLink
      {people}
      onclose={() => (screen = 'calendar')}
      ondone={async () => {
        screen = 'calendar';
        await reload();
      }}
    />
  {:else if screen === 'first-signin'}
    <SignIn {people} {sources} onback={() => (screen = 'calendar')} onclose={() => (screen = 'calendar')} onsharelink={() => (screen = 'first-link')} ondone={firstDone} />
  {:else if screen === 'first-import'}
    <ImportFile {people} onback={() => (screen = 'calendar')} onclose={() => (screen = 'calendar')} ondone={firstDone} />
  {:else if screen === 'first-wifi' || wifiFirst}
    <WifiSetup
      mode="setup"
      {network}
      onskip={() => ((wifiSkipped = true), (screen = 'calendar'))}
      ondone={(next) => ((network = next), (screen = 'calendar'))}
    />
  {:else if firstRun && locationAsk}
    <LocationSetup
      mode="setup"
      {settings}
      {network}
      onsaved={useLocation}
      onskip={() => (locationAsk = false)}
      ondone={() => (locationAsk = false)}
    />
  {:else if firstRun}
    <FirstRun
      {now}
      {network}
      onsharelink={() => (screen = 'first-link')}
      onsignin={() => (screen = 'first-signin')}
      onimport={() => (screen = 'first-import')}
      onwifi={() => (screen = 'first-wifi')}
    />
  {:else}
    <Header
      {now}
      {sync}
      {view}
      themeMode={settings?.theme_mode}
      {searching}
      bind:query
      onsearch={openSearch}
      onclosesearch={closeSearch}
      onview={setView}
      ontheme={cycleTheme}
      onsettings={() => openSettings()}
      onstatus={openFailing}
    />
    <div class="stage" bind:clientHeight={stageHeight}>
      <SearchResults
        open={searching}
        stage={stageHeight}
        {query}
        {now}
        {people}
        {hidden}
        ontry={(example) => (query = example)}
        onpick={goToEvent}
        ongoto={goToDay}
      />
      <div class="calendar">
        <Toolbar
          {title}
          {view}
          step={viewDirection}
          {people}
          onback={() => move(-1)}
          ontoday={() => (anchor = new Date())}
          onforward={() => move(1)}
          ontoggleperson={togglePerson}
        />
        <div class="views">
          {#key view}
            <div class="pane" in:slidePane={{ step: viewDirection }} out:slidePane={{ step: viewDirection, out: true }}>
              {#if view === 'Day'}
                <DayView
                  day={startOfDay(anchor)}
                  {now}
                  {version}
                  {people}
                  {hidden}
                  onswipe={(direction) => move(direction === 'next' ? 1 : -1)}
                  onpick={(event) => (picked = event)}
                />
              {:else if view === 'Month'}
                <MonthView
                  range={month}
                  month={anchor}
                  {now}
                  {version}
                  {hidden}
                  onswipe={(direction) => move(direction === 'next' ? 1 : -1)}
                  onopen={openWeek}
                  onmore={openDay}
                  onpick={(event) => (picked = event)}
                />
              {:else}
                <WeekView
                  days={week.days}
                  {now}
                  {version}
                  {hidden}
                  onswipe={(direction) => move(direction === 'next' ? 1 : -1)}
                  onmore={openDay}
                  onpick={(event) => (picked = event)}
                  onadd={writable.length ? (day) => openEditor({ day }) : undefined}
                />
              {/if}
            </div>
          {/key}
        </div>
      </div>
    </div>
    {#if writable.length && !searching}
      <AddButton onadd={addFromButton} />
    {/if}
    {#if picked}
      <EventDetails
        event={picked}
        {people}
        {sources}
        onclose={closeDetails}
        onedit={(event) => openEditor({ event })}
        ondelete={askDelete}
      />
    {/if}
    {#if editing}
      <EventEditor
        event={editing.event ?? null}
        day={editing.day ?? null}
        origin={editing.origin ?? null}
        {now}
        calendars={writable}
        {people}
        onclose={() => (editing = null)}
        onsaved={saved}
      />
    {/if}
    {#if deleting}
      <ScopeDialog
        title="Delete {deleting.title}?"
        text={deleting.repeating
          ? 'It repeats. Choose which ones to delete. This can’t be undone here.'
          : 'This can’t be undone here.'}
        choices={deleteChoices(deleting)}
        action="Delete"
        danger
        busy={deleteBusy}
        error={deleteError}
        onconfirm={confirmDelete}
        oncancel={() => (deleting = null)}
      />
    {/if}
  {/if}
</main>
<Keyboard />

<style>
  main {
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 24px 28px var(--keyboard-space, 24px);
    overflow: hidden;
  }

  /* The search keyboard covers the calendar instead of squeezing it. */
  main.searching {
    padding-bottom: 24px;
  }

  /* Holds the search results and the calendar. The calendar keeps the stage's full height, so
     opening the results slides it down and out of the bottom instead of squeezing it. */
  .stage {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .calendar {
    flex: none;
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  /* Picking Day, Week or Month slides the old view out and the new one in after it. They share
     one cell while they pass, and nothing shows outside it. */
  .views {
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
</style>
