<script>
  // The shell every view sits inside: header, toolbar, polling of status and theme, the clock,
  // and the idle return to today.
  import { onMount } from 'svelte';
  import Header from './components/Header.svelte';
  import Toolbar from './components/Toolbar.svelte';
  import EventDetails from './components/EventDetails.svelte';
  import DayView from './views/DayView.svelte';
  import MonthView from './views/MonthView.svelte';
  import WeekView from './views/WeekView.svelte';
  import {
    getPeople,
    getSettings,
    getSources,
    getStatus,
    getTheme,
    poll,
    setPersonVisible,
    STATUS_EVERY_MS,
    THEME_EVERY_MS
  } from './lib/api.js';
  import { msToNextMinute } from './lib/clock.js';
  import { watchIdle } from './lib/idle.js';
  import { addDays, addMonths, monthRange, startOfDay, SUNDAY, weekRange } from './lib/dates.js';
  import { hiddenIds, withVisible } from './lib/people.js';
  import { syncStatus } from './lib/syncStatus.js';
  import { applyTheme } from './lib/theme.js';
  import { dayTitle } from './lib/day.js';
  import { monthTitle } from './lib/month.js';
  import { rangeTitle } from './lib/week.js';

  let now = $state(new Date());
  let online = $state(true);
  let status = $state(null);
  let sources = $state([]);
  let refreshMinutes = $state(5);
  let weekStart = $state(SUNDAY);
  let people = $state([]);

  // 'Day', 'Week' or 'Month', from the view switch.
  let view = $state('Week');
  // The day on screen, or any day in the week or month on screen. Arrows and swipes move it a
  // day, a week or a month, "Today" brings it back.
  let anchor = $state(new Date());
  // The event whose details sheet is open, or null.
  let picked = $state(null);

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

  // After 2 minutes with no touch: back to today, and any open sheet closes (FR-25).
  function backToToday() {
    anchor = new Date();
    picked = null;
  }

  function openWeek(day) {
    anchor = day;
    view = 'Week';
  }

  function openDay(day) {
    anchor = day;
    view = 'Day';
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
  }

  let themeKnown = false;
  async function checkTheme() {
    const theme = await getTheme();
    // No fade on the first answer, so a dark screen at night doesn't start light.
    applyTheme(theme.effective, { fade: themeKnown });
    themeKnown = true;
    const settings = await getSettings();
    refreshMinutes = settings.refresh_minutes ?? refreshMinutes;
    weekStart = settings.week_start ?? weekStart;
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
    const stopIdle = watchIdle(window, backToToday);
    return () => {
      clearTimeout(clockTimer);
      stopIdle();
      stopStatus();
      stopTheme();
    };
  });
</script>

<main>
  <Header {now} {sync} {view} onview={(next) => (view = next)} />
  <Toolbar
    {title}
    {people}
    onback={() => move(-1)}
    ontoday={() => (anchor = new Date())}
    onforward={() => move(1)}
    ontoggleperson={togglePerson}
  />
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
    />
  {/if}
  {#if picked}
    <EventDetails event={picked} {people} {sources} onclose={() => (picked = null)} />
  {/if}
</main>

<style>
  main {
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 24px 28px;
  }
</style>
