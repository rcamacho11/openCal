<script>
  // The shell every view sits inside: header, polling of status and theme, and the clock.
  // Views come in later steps, each from an approved Figma frame.
  import { onMount } from 'svelte';
  import Header from './components/Header.svelte';
  import { getSettings, getSources, getStatus, getTheme, poll, STATUS_EVERY_MS, THEME_EVERY_MS } from './lib/api.js';
  import { msToNextMinute } from './lib/clock.js';
  import { syncStatus } from './lib/syncStatus.js';
  import { applyTheme } from './lib/theme.js';

  let now = $state(new Date());
  let online = $state(true);
  let status = $state(null);
  let sources = $state([]);
  let refreshMinutes = $state(5);

  let sync = $derived(syncStatus({ online, status, sources, refreshMinutes, now }));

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
    refreshMinutes = (await getSettings()).refresh_minutes ?? refreshMinutes;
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
