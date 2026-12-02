<script>
  // Display settings (Figma "Settings / 6 display"): theme, location, week start and how often
  // calendars are checked. Each choice saves at once with PUT /api/settings, which replaces the
  // whole object, so every save sends all of it.
  import Icon from '../components/Icon.svelte';
  import Segmented from '../components/Segmented.svelte';
  import {
    locationWords,
    parseLocation,
    REFRESH_CHOICES,
    THEME_CHOICES,
    themeHint,
    WEEK_START_CHOICES
  } from '../lib/settings.js';

  // settings: GET /api/settings. theme: GET /api/theme, for today's sunset.
  // onsave(next) saves the whole settings object and throws with plain words if it fails.
  let { settings, theme, onsave } = $props();

  let problem = $state('');
  let editingPlace = $state(false);
  let latitudeText = $state('');
  let longitudeText = $state('');

  let place = $derived(locationWords(settings.latitude, settings.longitude));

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

  function changePlace() {
    latitudeText = settings.latitude == null ? '' : String(settings.latitude);
    longitudeText = settings.longitude == null ? '' : String(settings.longitude);
    problem = '';
    editingPlace = true;
  }

  async function savePlace() {
    const parsed = parseLocation(latitudeText, longitudeText);
    if (parsed.error) {
      problem = parsed.error;
      return;
    }
    if (await save(parsed)) editingPlace = false;
  }
</script>

<section class="panel" aria-label="Display">
  <div class="setting-row tall">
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

  <div class="setting-row tall">
    <div class="setting-words">
      <div class="setting-label">Location</div>
      <div class="setting-hint">Used only to work out sunrise and sunset. It stays on this device.</div>
    </div>
    {#if editingPlace}
      <div class="place-fields">
        <input
          class="field-input"
          aria-label="Latitude"
          placeholder="Latitude"
          inputmode="decimal"
          autocomplete="off"
          bind:value={latitudeText}
        />
        <input
          class="field-input"
          aria-label="Longitude"
          placeholder="Longitude"
          inputmode="decimal"
          autocomplete="off"
          bind:value={longitudeText}
        />
        <button class="pill-button" onclick={() => ((editingPlace = false), (problem = ''))}>Cancel</button>
        <button class="pill-button primary" onclick={savePlace}>Save</button>
      </div>
    {:else}
      <div class="place">
        <Icon name="place" size={22} />
        <span class="place-words">{place ?? 'Not set'}</span>
        <button class="pill-button" onclick={changePlace}>Change</button>
      </div>
    {/if}
  </div>
  <div class="divider"></div>

  <div class="setting-row tall">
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

  <div class="setting-row tall">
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

  .place-fields {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .place-fields .field-input {
    width: 150px;
    height: 52px;
  }

  .problem-text {
    margin: 0 0 16px;
  }
</style>
