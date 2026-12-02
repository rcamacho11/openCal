<script>
  // The shell every view sits inside: header, toolbar, polling of status and theme, and the clock.
  // Week view is the only view so far. Day and month come in later steps.
  import { onMount } from 'svelte';
  import Header from './components/Header.svelte';
  import Toolbar from './components/Toolbar.svelte';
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
  import { addDays, SUNDAY, weekRange } from './lib/dates.js';
  import { hiddenIds, withVisible } from './lib/people.js';
  import { syncStatus } from './lib/syncStatus.js';
  import { applyTheme } from './lib/theme.js';
  import { rangeTitle } from './lib/week.js';

  let now = $state(new Date());
  let online = $state(true);
  let status = $state(null);
  let sources = $state([]);
  let refreshMinutes = $state(5);
  let weekStart = $state(SUNDAY);
  let people = $state([]);

  // Any day in the week on screen. Arrows and swipes move it a week, "Today" brings it back.
  let anchor = $state(new Date());

  let sync = $derived(syncStatus({ online, status, sources, refreshMinutes, now }));
  let week = $derived(weekRange(anchor, weekStart));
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

  function moveWeeks(n) {
    anchor = addDays(anchor, 7 * n);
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
    return () => {
      clearTimeout(clockTimer);
      stopStatus();
      stopTheme();
    };
  });
</script>

<main>
  <Header {now} {sync} />
  <Toolbar
    title={rangeTitle(week.days)}
    {people}
    onback={() => moveWeeks(-1)}
    ontoday={() => (anchor = new Date())}
    onforward={() => moveWeeks(1)}
    ontoggleperson={togglePerson}
  />
  <WeekView days={week.days} {now} {version} {hidden} onswipe={(direction) => moveWeeks(direction === 'next' ? 1 : -1)} />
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
