<script>
  // Device settings (Figma "Settings / device"): Wi-Fi, the date and time, location, theme, week
  // start and how often calendars are checked. Each choice saves at once with PUT /api/settings,
  // which replaces the whole object, so every save sends all of it. Wi-Fi and Location open their
  // own screens.
  // Setting the clock by hand comes with its own issue, so Date and time only shows it for now.
  import Icon from '../components/Icon.svelte';
  import Segmented from '../components/Segmented.svelte';
  import WifiBars from '../components/WifiBars.svelte';
  import { clockParts } from '../lib/clock.js';
  import { wifiHint, wifiName } from '../lib/wifi.js';
  import { locationRow } from '../lib/location.js';
  import {
    REFRESH_CHOICES,
    THEME_CHOICES,
    themeHint,
    WEEK_START_CHOICES
  } from '../lib/settings.js';

  // settings: GET /api/settings. theme: GET /api/theme, for today's sunset. network: GET
  // /api/network. onsave(next) saves the whole settings object and throws with plain words if it
  // fails. onwifi() opens the Wi-Fi screen. place: the saved town (GET /api/location), and
  // onlocation() opens the location screen.
  let { settings, theme, network = null, now = new Date(), place = null, onsave, onwifi, onlocation } = $props();

  let clock = $derived(clockParts(now));
  // "Central Time", in the device's time zone.
  let zone = $derived(
    new Intl.DateTimeFormat('en-US', { timeZoneName: 'longGeneric' })
      .formatToParts(now)
      .find((p) => p.type === 'timeZoneName')?.value ?? ''
  );

  let problem = $state('');
  let location = $derived(locationRow(settings, place));

  async function save(changes) {
    problem = '';
    try {
      await onsave({ ...settings, ...changes });
      return true;
    } catch (error) {
      problem = error.message;
      return false;
    }
  }
</script>

<section class="panel" aria-label="Device">
  <div class="setting-row">
    <div class="setting-words">
      <div class="setting-label">Wi-Fi</div>
      <div class="setting-hint">{wifiHint(network)}</div>
    </div>
    <div class="place">
      {#if network?.connected === 'wifi'}<WifiBars bars={4} />{:else}<Icon name="wifi" />{/if}
      <span class="place-words">{wifiName(network)}</span>
      {#if network?.wifi}<button class="pill-button" onclick={onwifi}>Change</button>{/if}
    </div>
  </div>
  <div class="divider"></div>

  <div class="setting-row">
    <div class="setting-words">
      <div class="setting-label">Date and time</div>
      <div class="setting-hint">{network?.clock_synced === false ? 'Not set from the internet yet.' : 'Set from the internet.'}</div>
    </div>
    <div class="place">
      <Icon name="time" size={22} />
      <span class="place-words">{clock.time} {clock.ampm}{zone ? `, ${zone}` : ''}</span>
    </div>
  </div>
  <div class="divider"></div>

  <div class="setting-row">
    <div class="setting-words">
      <div class="setting-label">Location</div>
      <div class="setting-hint">{location.hint}</div>
    </div>
    <div class="place">
      <Icon name="place" size={22} />
      <span class="place-words">{location.value}</span>
      <button class="pill-button" onclick={onlocation}>Change</button>
    </div>
  </div>
  <div class="divider"></div>

  <div class="setting-row">
    <div class="setting-words">
      <div class="setting-label">Theme</div>
      <div class="setting-hint">{themeHint(settings.theme_mode, theme)}</div>
    </div>
    <Segmented
      label="Theme"
      choices={THEME_CHOICES}
      value={settings.theme_mode}
      onchange={(theme_mode) => save({ theme_mode })}
    />
  </div>
  <div class="divider"></div>

  <div class="setting-row">
    <div class="setting-words">
      <div class="setting-label">Week starts on</div>
      <div class="setting-hint">For the week and month views.</div>
    </div>
    <Segmented
      label="Week starts on"
      choices={WEEK_START_CHOICES}
      value={settings.week_start}
      onchange={(week_start) => save({ week_start })}
    />
  </div>
  <div class="divider"></div>

  <div class="setting-row">
    <div class="setting-words">
      <div class="setting-label">Check calendars every</div>
      <div class="setting-hint">Sync now on the top bar checks them right away.</div>
    </div>
    <Segmented
      label="Check calendars every"
      choices={REFRESH_CHOICES}
      value={settings.refresh_minutes}
      onchange={(refresh_minutes) => save({ refresh_minutes })}
    />
  </div>

  {#if problem}
    <p class="problem-text" role="alert">{problem}</p>
  {/if}
</section>

<style>
  .panel {
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    padding: 8px 32px;
    border-radius: 20px;
    background: var(--theme-surface);
  }

  .place {
    display: flex;
    align-items: center;
    gap: 16px;
    color: var(--theme-muted);
  }

  .place-words {
    font-size: 17px;
    font-weight: 700;
    color: var(--theme-text);
  }

  .problem-text {
    margin: 0 0 16px;
  }
</style>
