<script>
  // Import a calendar file from a USB stick (Figma "Import / 1 plug in" to "4 can't read"). It
  // waits for a stick, lists the calendar files on it, shows what the picked one holds, then
  // copies it in under a name and a person. The stick is never changed, and the screen only
  // ever sends a file id the backend made (docs/security.md).
  import { onMount, untrack } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Flow from './Flow.svelte';
  import PersonPicker from './PersonPicker.svelte';
  import { getUsbFile, getUsbFiles, importUsbFile } from '../lib/api.js';
  import {
    calendarName,
    foundWords,
    LOOK_EVERY_MS,
    previewWords,
    savedWords,
    sizeWords,
    tooBigWords
  } from '../lib/usb.js';

  // ondone(source) runs after the import, onback goes to the screen before, onclose leaves.
  let { people, personId = null, onback, onclose, ondone } = $props();

  let listing = $state(null);
  // The file being named: { file, preview }.
  let picked = $state(null);
  // The id of a file that couldn't be read, and its name.
  let bad = $state(null);
  let opening = $state(null);
  let name = $state('');
  let whose = $state(untrack(() => personId ?? people[0]?.id ?? null));
  let saving = $state(false);
  let problem = $state('');

  let files = $derived(listing?.files ?? []);
  let waiting = $derived(!listing?.plugged_in);

  async function look() {
    try {
      listing = await getUsbFiles();
    } catch {
      // The next look tries again.
    }
  }

  async function open(file) {
    if (file.too_big || opening) return;
    opening = file.id;
    problem = '';
    try {
      const preview = await getUsbFile(file.id);
      bad = null;
      picked = { file, preview };
      name = calendarName(file.name);
    } catch (error) {
      if (error.status === 422) bad = { id: file.id, name: file.name };
      else problem = error.status ? error.message : 'openCal couldn’t open that file. Try again.';
    } finally {
      opening = null;
    }
  }

  async function submit(e) {
    e.preventDefault();
    if (saving || !picked) return;
    saving = true;
    problem = '';
    try {
      const source = await importUsbFile({
        file_id: picked.file.id,
        name: name.trim() || calendarName(picked.file.name),
        person_id: whose
      });
      ondone(source);
    } catch (error) {
      problem = error.status ? error.message : 'openCal couldn’t import that file. Try again.';
    } finally {
      saving = false;
    }
  }

  onMount(() => {
    look();
    const timer = setInterval(() => {
      if (!picked) look();
    }, LOOK_EVERY_MS);
    return () => clearInterval(timer);
  });
</script>

{#if picked}
  <Flow
    where="Add a calendar"
    tag="File"
    onback={() => ((picked = null), (problem = ''))}
    {onclose}
    title="Name this calendar"
    lead="Tap a person to say whose calendar it is. Their color goes on every event from it."
  >
    <form class="name-form" onsubmit={submit}>
      <div class="file-card">
        <span class="file-icon"><Icon name="list" size={20} /></span>
        <span class="file-words">
          <span class="file-name small">{picked.file.name}</span>
          <span class="setting-hint">{previewWords(picked.preview)}</span>
        </span>
      </div>
      <div class="field">
        <label class="field-label" for="import-name">Name</label>
        <input id="import-name" class="field-input" maxlength="80" autocomplete="off" bind:value={name} />
      </div>
      {#if problem}<p class="problem-text" role="alert">{problem}</p>{/if}
      <div class="who">
        {#if people.length}
          <span class="field-label">Whose calendar</span>
          <PersonPicker {people} value={whose} onchange={(id) => (whose = id)} />
        {/if}
        <button class="pill-button primary" type="submit" disabled={saving}>
          {saving ? 'Importing…' : 'Import calendar'}
        </button>
      </div>
    </form>
  </Flow>
{:else if waiting}
  <Flow
    where="Add a calendar"
    tag="File"
    {onback}
    {onclose}
    title="Import a calendar file"
    lead="Export the calendar as a file from its app or website, save it on a USB stick, and plug the stick into this screen."
  >
    {#snippet hint()}<Icon name="private" size={20} />openCal copies the file and never changes the stick.{/snippet}
    <div class="waiting">
      <svg width="208" height="72" viewBox="0 0 208 72" aria-hidden="true">
        <rect x="0" y="0" width="150" height="72" rx="14" fill="var(--theme-accent)" />
        <rect x="48" y="32" width="54" height="8" rx="4" fill="var(--theme-on-accent)" opacity="0.5" />
        <rect x="150" y="12" width="58" height="48" rx="6" fill="var(--theme-raised)" />
        <rect x="162" y="22" width="12" height="8" rx="2" fill="var(--theme-muted)" />
        <rect x="162" y="42" width="12" height="8" rx="2" fill="var(--theme-muted)" />
      </svg>
      <h2>Waiting for a USB stick</h2>
      <p class="setting-hint">This screen moves on by itself once one is plugged in.</p>
    </div>
  </Flow>
{:else}
  <Flow
    where="Add a calendar"
    tag="File"
    {onback}
    {onclose}
    title={bad ? 'openCal can’t read this file' : 'Choose a file'}
    lead={bad
      ? `${bad.name} isn’t a calendar file, or it’s damaged. Export the calendar again from its app, or choose another file.`
      : foundWords(files.length)}
  >
    {#snippet hint()}
      {#if bad}
        <span class="nothing"><Icon name="problem" size={20} />Nothing was added.</span>
      {:else}
        <Icon name="sync" size={20} />A file is a copy. Import a newer one to update it.
      {/if}
    {/snippet}
    {#if problem}<p class="problem-text" role="alert">{problem}</p>{/if}
    {#each files as file (file.id)}
      <button
        class="file"
        class:bad={bad?.id === file.id}
        class:big={file.too_big}
        disabled={file.too_big}
        aria-busy={opening === file.id}
        onclick={() => open(file)}
      >
        <span class="file-icon"><Icon name="list" size={20} /></span>
        <span class="file-words">
          <span class="file-name">{file.name}</span>
          {#if file.too_big}
            <span class="file-note">{tooBigWords(file)}</span>
          {:else if bad?.id === file.id}
            <span class="file-note error"><span class="dot"></span>Can’t read this file</span>
          {:else}
            <span class="file-note"><span>{savedWords(file.modified)}</span><span>{sizeWords(file.size)}</span></span>
          {/if}
        </span>
        {#if !file.too_big}<span class="chevron"><Icon name="forward" size={22} /></span>{/if}
      </button>
    {/each}
  </Flow>
{/if}

<style>
  .waiting {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 100px 24px;
    border-radius: 24px;
    background: var(--theme-surface);
    text-align: center;
  }

  .waiting h2 {
    margin: 28px 0 0;
    font-size: 22px;
    font-weight: 800;
  }

  .waiting p {
    margin: 0;
  }

  .file {
    flex: none;
    display: flex;
    align-items: center;
    gap: 18px;
    min-height: 88px;
    padding: 0 24px;
    border-radius: 20px;
    background: var(--theme-surface);
    text-align: left;
    transition: scale 100ms;
  }

  .file:active:not(:disabled) {
    scale: 0.98;
  }

  .file.bad {
    box-shadow: inset 0 0 0 2px var(--theme-error);
  }

  .file.big {
    opacity: 0.4;
    cursor: default;
  }

  .file-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    background: var(--theme-raised);
  }

  .file-words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .file-name {
    font-size: 20px;
    font-weight: 800;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .file-name.small {
    font-size: 17px;
  }

  .file-note {
    display: flex;
    align-items: center;
    gap: 22px;
    font-size: 15px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .file-note.error {
    gap: 8px;
    color: var(--theme-text);
  }

  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--theme-error);
  }

  .chevron {
    flex: none;
    color: var(--theme-muted);
  }

  .nothing {
    display: flex;
    align-items: center;
    gap: 10px;
    color: var(--theme-text);
  }

  .name-form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .file-card {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 14px 18px;
    border-radius: 16px;
    background: var(--theme-surface);
  }

  .who {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .who .pill-button {
    margin-left: auto;
  }

  .problem-text {
    margin: 0;
  }
</style>
