<script>
  // Add a share link (Figma "Settings / 5 add share link"), or replace the link of one already
  // added. The link is sent once and never shown again: the field is cleared as soon as it is
  // saved, and the API never sends it back (docs/security.md). Saving starts a sync, so the new
  // calendar's events show up on their own.
  // openCal's keyboard comes up under the fields, and Next moves from the name to the link.
  import { untrack } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import PersonPicker from './PersonPicker.svelte';
  import { addShareLink, updateSource } from '../lib/api.js';
  import { googlePublic } from '../lib/settings.js';

  // replacing: a source whose link is being replaced, or null to add a new calendar.
  // ondone(source) runs after a save, onclose without one.
  let { people, personId = null, replacing = null, onclose, ondone } = $props();

  let name = $state('');
  let link = $state('');
  // The person this starts on. Picking another one later is up to the picker.
  let whose = $state(untrack(() => personId ?? people[0]?.id ?? null));
  let problem = $state('');
  let saving = $state(false);

  let ready = $derived(link.trim().length > 0 && !saving);
  // Google's public address only works for a public calendar (Figma "Settings / 12").
  let publicGoogle = $derived(googlePublic(link));

  async function submit(e) {
    e.preventDefault();
    if (!ready) return;
    problem = '';
    saving = true;
    try {
      const url = link.trim();
      const saved = replacing
        ? await updateSource(replacing.id, { url })
        : await addShareLink({ name: name.trim() || null, url, person_id: whose });
      link = '';
      ondone(saved);
    } catch (error) {
      problem = error.message;
    } finally {
      saving = false;
    }
  }
</script>

<div class="add-link">
  <div class="top-bar">
    <div class="top-left">
      <button class="round-button" aria-label="Back" onclick={onclose}><Icon name="back" /></button>
      <span class="where">{replacing ? replacing.name : 'Add a calendar'}</span>
      <span class="tag">Share link</span>
    </div>
    <button class="round-button" aria-label="Close" onclick={onclose}><Icon name="close" /></button>
  </div>

  <div class="body">
    <div class="words">
      <h1>{replacing ? 'Replace the share link' : 'Add a share link'}</h1>
      <p class="lead">
        {replacing
          ? 'Copy the calendar’s new share link from its own app or website. openCal keeps it private and never shows it again.'
          : 'Copy the calendar’s share link from its own app or website. openCal keeps it private and never shows it again.'}
      </p>
      <div class="hint"><Icon name="private" size={20} />Only shows events. It can’t change them.</div>
    </div>

    <form class="controls" onsubmit={submit}>
      {#if !replacing}
        <div class="field">
          <label class="field-label" for="link-name">Name</label>
          <input id="link-name" class="field-input" maxlength="80" autocomplete="off" placeholder="Calendar" bind:value={name} />
        </div>
      {/if}
      <div class="field">
        <label class="field-label" for="link-url">Share link</label>
        <input
          id="link-url"
          class="field-input"
          type="url"
          inputmode="url"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          placeholder="https://"
          bind:value={link}
        />
        {#if publicGoogle}
          <p class="warning" role="status">
            <Icon name="problem" size={18} />This is Google’s public address. It only works if the calendar is public. Use
            Secret address in iCal format, or the link you subscribed with.
          </p>
        {/if}
      </div>
      {#if problem}<p class="problem-text" role="alert">{problem}</p>{/if}
      <div class="who">
        {#if !replacing && people.length}
          <div class="who-left">
            <span class="field-label">Whose calendar</span>
            <PersonPicker {people} value={whose} onchange={(id) => (whose = id)} />
          </div>
        {/if}
        <button class="pill-button primary" type="submit" disabled={!ready}>
          {saving ? 'Checking the link…' : replacing ? 'Replace link' : 'Add calendar'}
        </button>
      </div>
    </form>
  </div>
</div>

<style>
  .warning {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    margin: 0;
    color: var(--theme-error);
    font-size: 14px;
    font-weight: 700;
    line-height: 20px;
  }

  .warning :global(svg) {
    flex: none;
    margin-top: 1px;
  }

  .add-link {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .top-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .top-left {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .where {
    font-size: 18px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .body {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 80px;
  }

  .words {
    flex: none;
    width: 430px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  h1 {
    margin: 0;
    font-size: 36px;
    font-weight: 800;
    line-height: 44px;
  }

  .lead {
    margin: 0;
    font-size: 17px;
    line-height: 26px;
    color: var(--theme-muted);
  }

  .hint {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 15px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .controls {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .problem-text {
    margin: 0;
  }

  .who {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
  }

  .who-left {
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .who .pill-button {
    margin-left: auto;
  }
</style>
