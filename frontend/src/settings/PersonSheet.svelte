<script>
  // Edit person (Figma "Settings / 4 edit person"): name, color, place on the people bar, and
  // remove. Each change saves at once. A removed person's calendars stay, with no one assigned.
  import { untrack } from 'svelte';
  import Bubble from '../components/Bubble.svelte';
  import Icon from '../components/Icon.svelte';
  import Sheet from './Sheet.svelte';
  import Swatches from './Swatches.svelte';
  import { removePerson, updatePerson } from '../lib/api.js';
  import { calendarsOf, movePerson, placeWords, renameChanges } from '../lib/settings.js';

  let { person, people, sources, onclose, onchanged, onremoved } = $props();

  // The field starts on the saved name and is the person's to change from there.
  let name = $state(untrack(() => person.name));
  let problem = $state('');

  let index = $derived(people.findIndex((p) => p.id === person.id));
  let count = $derived(calendarsOf(person.id, sources).length);

  async function act(task) {
    problem = '';
    try {
      await task();
    } catch (error) {
      problem = error.message;
    }
    await onchanged();
  }

  function saveName() {
    const next = name.trim();
    if (!next) {
      name = person.name;
      return;
    }
    if (next !== person.name) act(() => updatePerson(person.id, renameChanges(person, next)));
  }

  function move(step) {
    const { changes } = movePerson(people, person.id, step);
    act(async () => {
      for (const { id, sort_order } of changes) await updatePerson(id, { sort_order });
    });
  }

  function remove() {
    act(async () => {
      await removePerson(person.id);
      onremoved();
      onclose();
    });
  }

  // Closing saves a name that was typed but not yet saved.
  function close() {
    saveName();
    onclose();
  }
</script>

<Sheet label="Edit {person.name}" onclose={close}>
  {#snippet head()}
    <Bubble {person} size={44} />
    <h2 class="title">{person.name}</h2>
  {/snippet}

  <div class="field name">
    <label class="field-label" for="person-name">Name</label>
    <input
      id="person-name"
      class="field-input"
      maxlength="40"
      autocomplete="off"
      bind:value={name}
      onblur={saveName}
      onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  </div>

  <div class="divider"></div>
  <div class="setting-row color">
    <div class="setting-words"><div class="setting-label">Color</div></div>
    <Swatches value={person.color} onchange={(color) => act(() => updatePerson(person.id, { color }))} />
  </div>

  <div class="divider"></div>
  <div class="setting-row">
    <div class="setting-words">
      <div class="setting-label">Place on the people bar</div>
      <div class="setting-hint">{placeWords(person, people)}</div>
    </div>
    <button class="pill-button" disabled={index <= 0} onclick={() => move(-1)}><Icon name="back" size={22} />Move left</button>
    <button class="pill-button" disabled={index >= people.length - 1} onclick={() => move(1)}>
      <Icon name="forward" size={22} />Move right
    </button>
  </div>

  <div class="divider"></div>
  <div class="actions">
    <button class="pill-button" onclick={remove}><Icon name="remove" size={22} />Remove person</button>
    <p class="setting-hint note">
      {#if count}
        {#if count === 1}
          {person.name}’s calendar stays in openCal until you give it to someone else.
        {:else}
          {person.name}’s {count} calendars stay in openCal until you give them to someone else.
        {/if}
      {:else}
        {person.name} has no calendars, so nothing else changes.
      {/if}
    </p>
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

  .name {
    padding: 16px 0;
  }

  .setting-row {
    gap: 12px;
  }

  .color {
    min-height: 96px;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 12px;
    padding-top: 20px;
  }

  .note {
    max-width: 380px;
    margin: 0;
    line-height: 20px;
  }

  .problem-text {
    margin: 12px 0 0;
  }
</style>
