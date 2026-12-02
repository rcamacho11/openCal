<script>
  // Set your location (Figma "Setup / location" and "Device / location"). On first run it opens
  // after Wi-Fi: online, it finds the location by itself and turns on Set automatically; offline,
  // or when that fails, it opens the town search. In settings it shows Set automatically when it
  // is on, or the town search. Picking a town or typing latitude and longitude turns Set
  // automatically off. Town search never leaves the device; the lookup asks ipapi.co (docs/api.md).
  import { onMount, tick } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Toggle from '../components/Toggle.svelte';
  import Flow from './Flow.svelte';
  import Steps from './Steps.svelte';
  import { getPlace, locateNow, putLocation, searchPlaces } from '../lib/api.js';
  import { keyboardState } from '../lib/keyboardState.svelte.js';
  import {
    coordinateWords,
    NOT_FOUND,
    pickedLead,
    placeRows,
    regionLine,
    SEARCH_DELAY_MS,
    townWords
  } from '../lib/location.js';
  import { parseLocation } from '../lib/settings.js';

  // mode: 'setup' (first run) or 'settings'. settings: GET /api/settings. place: the saved town
  // from GET /api/location, or null. network: GET /api/network.
  // onsaved(result) hands back each saved PUT /api/location answer. ondone() leaves the screen:
  // the next first run step, or back to the Device tab. onskip() is Skip for now on first run.
  let { mode = 'setup', settings, place = null, network = null, onsaved = () => {}, ondone, onskip = null, onback = null } =
    $props();

  let setup = $derived(mode === 'setup');
  let where = $derived(setup ? 'Set up openCal' : 'Settings');

  // 'loading', 'finding', 'search', 'picked', 'coords' or 'automatic'. The first page is picked
  // from the props, so the search page never flashes before the right one.
  const firstPage = () =>
    mode === 'setup' ? (network?.internet ? 'finding' : 'search') : settings?.location_auto && place ? 'loading' : 'search';
  let page = $state(firstPage());
  let query = $state('');
  let results = $state([]);
  let searched = $state(false);
  // The town on the picked or automatic page: GET /api/places/{id}.
  let details = $state(null);
  // The picked page came from the lookup on first run: it is already saved.
  let found = $state(false);
  let checkedAt = $state(null);
  let failed = $state(false);
  let problem = $state('');
  let busy = $state(false);
  let latitudeText = $state('');
  let longitudeText = $state('');

  let rows = $derived(details ? placeRows(details, { checkedAt: page === 'automatic' ? checkedAt : null }) : []);

  // Search after each letter, SEARCH_DELAY_MS after the last one. Only the newest answer shows.
  let asked = 0;
  $effect(() => {
    const q = query.trim();
    const mine = ++asked;
    if (!q) {
      results = [];
      searched = false;
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const answer = await searchPlaces(q);
        if (mine === asked) {
          results = answer;
          searched = true;
        }
      } catch {
        if (mine === asked) results = [];
      }
    }, SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  });

  async function openSearch() {
    page = 'search';
    problem = '';
    await tick();
    document.getElementById('town-search')?.focus();
  }

  async function show(placeId) {
    problem = '';
    try {
      details = await getPlace(placeId);
      return true;
    } catch {
      problem = 'openCal couldn’t open that town. Try again.';
      return false;
    }
  }

  async function pick(row) {
    found = false;
    if (await show(row.id)) page = 'picked';
  }

  // First run: online, the lookup starts as the step opens. It saves on success.
  async function find() {
    page = 'finding';
    failed = false;
    try {
      const result = await locateNow();
      if (page !== 'finding') return; // Search instead was tapped meanwhile
      onsaved(result);
      found = true;
      if (await show(result.place.id)) page = 'picked';
      else openSearch();
    } catch {
      if (page !== 'finding') return;
      failed = true;
      openSearch();
    }
  }

  async function save(body) {
    busy = true;
    problem = '';
    try {
      const result = await putLocation(body);
      onsaved(result);
      return result;
    } catch (error) {
      problem = error.status === 502 ? NOT_FOUND : error.message;
      return null;
    } finally {
      busy = false;
    }
  }

  async function confirm() {
    // On first run the lookup already saved it; Continue only moves on.
    if (found) return ondone();
    if (await save({ place_id: details.id })) ondone();
  }

  async function turnAutoOn() {
    failed = false;
    const result = await save({ auto: true });
    if (!result) {
      failed = true;
      problem = '';
      return;
    }
    checkedAt = result.settings.location_checked_at;
    if (await show(result.place.id)) page = 'automatic';
  }

  async function openCoords() {
    latitudeText = settings?.latitude == null ? '' : String(settings.latitude);
    longitudeText = settings?.longitude == null ? '' : String(settings.longitude);
    problem = '';
    page = 'coords';
    await tick();
    document.getElementById('latitude')?.focus();
  }

  async function saveCoords(e) {
    e?.preventDefault();
    const parsed = parseLocation(latitudeText, longitudeText);
    if (parsed.error) {
      problem = parsed.error;
      return;
    }
    if (await save(parsed)) ondone();
  }

  onMount(async () => {
    if (setup) {
      if (network?.internet) find();
      else openSearch();
      return;
    }
    if (settings?.location_auto && place) {
      checkedAt = settings.location_checked_at;
      if (await show(place.id)) {
        page = 'automatic';
        return;
      }
    }
    openSearch();
  });
</script>

{#snippet autoRow(on)}
  <div class="auto-row">
    <div class="auto-words">
      <div class="setting-label">Set automatically</div>
      <div class="setting-hint">From your internet address, at start up and when the wall comes back online.</div>
    </div>
    <Toggle {on} label="Set automatically" disabled={busy} onchange={(next) => (next ? turnAutoOn() : openSearch())} />
  </div>
{/snippet}

{#snippet card()}
  <ul class="place-card">
    {#each rows as row (row.icon)}
      <li>
        <span class="mark"><Icon name={row.icon} size={22} /></span>
        <span class="row-words"><span class="big">{row.words}</span><span class="sub">{row.sub}</span></span>
      </li>
    {/each}
  </ul>
{/snippet}

{#if page === 'loading'}
  <div class="loading" aria-busy="true"></div>
{:else if page === 'finding'}
  <Flow
    {where}
    onback={onback}
    title="Finding your location"
    lead="openCal is asking ipapi.co where your internet address is, then picks the nearest town on its own list. This takes a few seconds."
  >
    {#snippet actions()}
      <button class="pill-button" onclick={openSearch}>Search instead</button>
    {/snippet}
    <Steps
      steps={[
        { key: 'net', state: 'done', words: 'Connected to the internet' },
        { key: 'ask', state: 'active', words: 'Asking ipapi.co' },
        { key: 'pick', state: 'waiting', words: 'Picking the nearest town' }
      ]}
    />
    <p class="hint-line"><Icon name="private" size={18} />Only the wall’s internet address goes to ipapi.co. Nothing about your calendars or household is sent.</p>
  </Flow>
{:else if page === 'picked' && details}
  <Flow
    {where}
    onback={openSearch}
    title={(found ? 'Near ' : '') + townWords(details)}
    lead={pickedLead(details, { found, setup })}
  >
    {#snippet actions()}
      <button class="pill-button primary" disabled={busy} onclick={confirm}><Icon name="done" size={22} />{setup ? 'Continue' : 'Save location'}</button>
      <button class="pill-button" onclick={openSearch}>{found ? 'Pick another town' : 'Search again'}</button>
    {/snippet}
    {@render card()}
    {#if problem}<p class="problem-text" role="alert">{problem}</p>{/if}
  </Flow>
{:else if page === 'automatic' && details}
  <Flow
    {where}
    {onback}
    title="Your location"
    lead="openCal finds the nearest town from your internet address. It changes the location and time zone only when the wall has moved more than 50 km."
  >
    {#snippet hint()}
      <div class="left-stack">
        {@render autoRow(true)}
        <button class="pill-button" onclick={openSearch}><Icon name="search" size={22} />Search for a town</button>
      </div>
    {/snippet}
    {@render card()}
    <p class="hint-line"><Icon name="list" size={18} />Picking a town or typing latitude and longitude turns Set automatically off.</p>
  </Flow>
{:else if page === 'coords'}
  <Flow
    {where}
    onback={openSearch}
    title="Latitude and longitude"
    lead="For a place that isn’t on the list. Use decimal degrees. South and west start with a minus."
  >
    <form class="coords" onsubmit={saveCoords}>
      <div class="field">
        <label class="field-label" for="latitude">Latitude</label>
        <input id="latitude" class="field-input" inputmode="decimal" autocomplete="off" placeholder="45.52" bind:value={latitudeText} />
      </div>
      <div class="field">
        <label class="field-label" for="longitude">Longitude</label>
        <input id="longitude" class="field-input" inputmode="decimal" autocomplete="off" placeholder="-122.6" data-keyboard-action="Save" bind:value={longitudeText} />
      </div>
      <p class="hint-line"><Icon name="place" size={18} />Find them in any map app: press and hold on your home.</p>
      {#if problem}<p class="problem-text" role="alert">{problem}</p>{/if}
      {#if !keyboardState.up}
        <button class="pill-button primary save" type="submit" disabled={busy}><Icon name="done" size={22} />Save location</button>
      {/if}
    </form>
  </Flow>
{:else}
  <Flow
    {where}
    onback={onback}
    title="Set your location"
    lead="Type your town or city. openCal sets the clock’s time zone from it and works out sunrise and sunset for the Auto theme."
  >
    {#snippet hint()}
      <div class="left-stack">
        {#if setup}
          <div class="buttons">
            <button class="pill-button" onclick={openCoords}>Type latitude and longitude</button>
            {#if onskip}<button class="pill-button" onclick={onskip}>Skip for now</button>{/if}
          </div>
        {:else}
          {@render autoRow(false)}
          <button class="pill-button" onclick={openCoords}>Type latitude and longitude</button>
        {/if}
      </div>
    {/snippet}
    <div class="search">
      <Icon name="search" size={22} />
      <input
        id="town-search"
        aria-label="Town or city"
        placeholder="Town or city"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        maxlength="80"
        data-keyboard-action="Search"
        bind:value={query}
      />
    </div>
    {#if query.trim()}
      {#each results as row (row.id)}
        <button class="town" onclick={() => pick(row)}>
          <Icon name="place" size={22} />
          <span class="row-words"><span class="name">{row.name}</span><span class="sub">{regionLine(row)}</span></span>
          <span class="coords-words">{coordinateWords(row)}</span>
        </button>
      {:else}
        {#if searched}<p class="hint-line">No town by that name on the list. Try a bigger town nearby, or type latitude and longitude.</p>{/if}
      {/each}
    {:else if failed}
      <p class="hint-line error"><Icon name="problem" size={18} />{NOT_FOUND}</p>
    {:else}
      <p class="hint-line"><Icon name="private" size={18} />Works without internet. The list of places is on this device, and your location stays here too.</p>
      {#if !setup}<p class="hint-line"><Icon name="list" size={18} />Picking a town here turns Set automatically off.</p>{/if}
    {/if}
    {#if problem}<p class="problem-text" role="alert">{problem}</p>{/if}
  </Flow>
{/if}

<style>
  .loading {
    flex: 1;
  }

  .left-stack {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 16px;
    width: 100%;
    color: var(--theme-text);
  }

  .buttons {
    display: flex;
    gap: 12px;
  }

  .auto-row {
    align-self: stretch;
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 16px 20px;
    border-radius: 16px;
    background: var(--theme-surface);
  }

  .auto-words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }

  .search {
    flex: none;
    display: flex;
    align-items: center;
    gap: 12px;
    height: 60px;
    padding: 0 18px;
    border-radius: 14px;
    background: var(--theme-surface);
    box-shadow: inset 0 0 0 2px var(--theme-accent);
    color: var(--theme-muted);
  }

  .search input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: none;
    font: inherit;
    font-size: 18px;
    font-weight: 700;
    color: var(--theme-text);
  }

  .town {
    flex: none;
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 64px;
    padding: 0 18px;
    border-radius: 16px;
    background: var(--theme-surface);
    text-align: left;
    color: var(--theme-muted);
    transition: scale 100ms;
  }

  .town:active {
    scale: 0.98;
  }

  .row-words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .name,
  .big {
    font-weight: 800;
    color: var(--theme-text);
  }

  .name {
    font-size: 18px;
  }

  .big {
    font-size: 19px;
  }

  .sub {
    font-size: 13px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .coords-words {
    font-size: 14px;
    font-weight: 800;
  }

  .place-card {
    margin: 0;
    padding: 12px;
    list-style: none;
    border-radius: 24px;
    background: var(--theme-surface);
  }

  .place-card li {
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 76px;
    padding: 0 16px;
  }

  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: 22px;
    background: var(--theme-raised);
  }

  .hint-line {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    margin: 4px 4px 0;
    font-size: 15px;
    font-weight: 700;
    line-height: 21px;
    color: var(--theme-muted);
  }

  .hint-line :global(svg) {
    flex: none;
    margin-top: 2px;
  }

  .hint-line.error {
    color: var(--theme-error);
  }

  .coords {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .save {
    align-self: flex-start;
  }

  .problem-text {
    margin: 0 4px;
  }
</style>
