<script>
  // A calendar's sheet (Figma "Settings / 2 calendar proton" and "3 calendar share link"): its
  // status, on or off, whose it is, its color, editing, the link, and remove. Each change saves
  // at once. A share link is never shown back, only replaced (docs/security.md).
  import Icon from '../components/Icon.svelte';
  import Toggle from '../components/Toggle.svelte';
  import PersonPicker from './PersonPicker.svelte';
  import Sheet from './Sheet.svelte';
  import Swatches from './Swatches.svelte';
  import { removeSource, updateSource } from '../lib/api.js';
  import { calendarColor, calendarColorHint, sheetStatus, sourceChip } from '../lib/settings.js';

  let { source, people, now, onclose, onchanged, onreplacelink } = $props();

  let problem = $state('');

  let person = $derived(people.find((p) => p.id === source.person_id));
  let chip = $derived(sourceChip(source));
  let status = $derived(sheetStatus(source, now));
  let color = $derived(calendarColor(source, person));

  async function act(task, close = false) {
    problem = '';
    try {
      await task();
      if (close) onclose();
    } catch (error) {
      problem = error.message;
    }
    await onchanged();
  }

  const save = (changes) => act(() => updateSource(source.id, changes));

  // Picking the person's own color goes back to following the person.
  const pickColor = (key) => save({ color_override: key === person?.color ? null : key });

  const READ_ONLY = {
    'Share link': 'A share link can only be read.',
    File: 'An imported file can only be read.',
    Proton: 'openCal can only edit Proton calendars you signed in to.',
    Outlook: 'openCal can only edit Outlook calendars you signed in to.',
    iCloud: 'openCal can only edit iCloud calendars you signed in to.'
  };

  const LEAVES = {
    'Share link': 'Nothing changes in the calendar the link points to.',
    File: 'Its events leave the wall with it.',
    Proton: 'Nothing changes in Proton.',
    Outlook: 'Nothing changes in Outlook.',
    iCloud: 'Nothing changes in iCloud.'
  };
</script>

<Sheet label={source.name} {onclose}>
  {#snippet head()}
    <h2 class="title">{source.name}</h2>
    <span class="tag">{chip}</span>
  {/snippet}

  <div class="status" class:error={status.tone === 'error'} role="status">
    <span class="dot-box"><span class="dot" style:background="var(--theme-{status.tone})"></span></span>
    <span>{status.words}</span>
  </div>

  <div class="divider"></div>
  <div class="setting-row">
    <div class="setting-words">
      <div class="setting-label">Show on the wall</div>
      <div class="setting-hint">Off keeps it saved but hides its events.</div>
    </div>
    <Toggle on={source.enabled} label="Show on the wall" onchange={(enabled) => save({ enabled })} />
  </div>

  {#if people.length}
    <div class="divider"></div>
    <div class="setting-row">
      <div class="setting-words"><div class="setting-label">Whose calendar</div></div>
      <PersonPicker {people} value={source.person_id} onchange={(person_id) => save({ person_id })} />
    </div>
  {/if}

  <div class="divider"></div>
  <div class="setting-row">
    <div class="setting-words">
      <div class="setting-label">Color</div>
      <div class="setting-hint">{calendarColorHint(source, person)}</div>
    </div>
    <Swatches value={color} onchange={pickColor} />
  </div>

  <div class="divider"></div>
  {#if source.can_write}
    <div class="setting-row">
      <div class="setting-words">
        <div class="setting-label">Add and change events from the wall</div>
        <div class="setting-hint">Off means openCal only shows this calendar.</div>
      </div>
      <Toggle on={source.writable} label="Add and change events from the wall" onchange={(writable) => save({ writable })} />
    </div>
  {:else}
    <div class="setting-row">
      <div class="setting-words">
        <div class="setting-label">Editing</div>
        <div class="setting-hint">{READ_ONLY[chip]}</div>
      </div>
      <span class="read-only"><Icon name="private" size={22} />Read only</span>
    </div>
  {/if}

  {#if chip === 'Share link'}
    <div class="divider"></div>
    <div class="setting-row">
      <div class="setting-words">
        <div class="setting-label">Share link</div>
        <div class="setting-hint">Saved and kept private on this device.</div>
      </div>
      <button class="pill-button" onclick={onreplacelink}><Icon name="share link" size={22} />Replace link</button>
    </div>
  {/if}

  <div class="divider"></div>
  <div class="actions">
    <button class="pill-button" onclick={() => act(() => removeSource(source.id), true)}>
      <Icon name="remove" size={22} />Remove calendar
    </button>
    <p class="setting-hint note">Removes it from openCal only. {LEAVES[chip]}</p>
  </div>
  {#if problem}<p class="problem-text" role="alert">{problem}</p>{/if}
</Sheet>

<style>
  .title {
    margin: 0;
    font-size: 28px;
    font-weight: 800;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .status {
    display: flex;
    gap: 10px;
    padding: 8px 0 12px;
    font-size: 15px;
    font-weight: 700;
    line-height: 22px;
    color: var(--theme-muted);
  }

  .status.error {
    color: var(--theme-text);
  }

  .dot-box {
    flex: none;
    display: grid;
    place-items: center;
    height: 22px;
  }

  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }

  .read-only {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 15px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 12px;
    padding-top: 20px;
  }

  .note {
    max-width: 360px;
    margin: 0;
    line-height: 20px;
  }

  .problem-text {
    margin: 12px 0 0;
  }
</style>
