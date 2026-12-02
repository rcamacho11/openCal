<script>
  // The event editor (Figma "Event editor / 1 new" and "2 edit", FR-15, FR-16). It covers the
  // whole screen: title, calendar, place and notes on the left, All day, Starts and Ends on the
  // right. Text fields type with openCal's keyboard, the date and time fields open the time
  // picker in its place. Only writable calendars are offered. A change can't move an event to
  // another calendar, so when editing the other calendars show at 40%.
  //
  // Save sends POST or PATCH /api/events. A repeating event first asks which ones change. The
  // screen never changes events itself: onsaved tells the shell, which waits for the next
  // sync_version. If saving fails, the editor stays open with the changes and a plain message,
  // and nothing changed on the calendar. Titles, places and notes are inserted as text.
  import { untrack } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import Icon from './Icon.svelte';
  import ScopeDialog from './ScopeDialog.svelte';
  import TimePicker from './TimePicker.svelte';
  import Toggle from './Toggle.svelte';
  import { addEvent, updateEvent } from '../lib/api.js';
  import { initial, personColor } from '../lib/people.js';
  import { keyboardState } from '../lib/keyboardState.svelte.js';
  import {
    canChangeOne,
    eventBody,
    formFromEvent,
    lengthLabel,
    moveStart,
    newForm,
    onlyThisLabel,
    problem,
    saveFailure,
    serviceName,
    shortDate,
    timeText
  } from '../lib/editor.js';

  // event: the event to change, or null for a new one on `day`. calendars: writable sources.
  // people: GET /api/people, for the bubbles on the calendar chips. origin: where the + button
  // is on screen when it opened the editor, so the editor grows out of it and shrinks back.
  let { event = null, day = null, origin = null, now, calendars, people, onclose, onsaved } = $props();
  let titleField;

  // The form starts from the event or the day it opened with, and is the editor's own after that.
  const editing = untrack(() => event != null);
  let form = $state(untrack(() => (editing ? formFromEvent(event) : newForm(day, now, calendars))));
  // 'start' or 'end' while the time picker is up for it.
  let picking = $state(null);
  let saving = $state(false);
  let asking = $state(false);
  // { title, text } over the form when a save failed or the form isn't ready.
  let failure = $state(null);

  let source = $derived(calendars.find((c) => c.id === form.sourceId) ?? null);
  let length = $derived(lengthLabel(form));
  let raised = $derived(keyboardState.up || picking != null);

  function person(calendar) {
    return people.find((p) => p.id === calendar.person_id) ?? null;
  }

  function bubble(calendar) {
    const p = person(calendar);
    return { letter: p ? initial(p) : (calendar.name || '?').charAt(0).toUpperCase(), color: p ? personColor(p) : 'var(--theme-muted)' };
  }

  // The keyboard and the picker share the bottom of the screen, so one closes the other.
  function pick(which) {
    document.activeElement?.blur?.();
    picking = which;
  }

  function onPick(date) {
    form = picking === 'start' ? moveStart(form, date) : { ...form, end: date };
  }

  function save() {
    const wrong = problem(form);
    if (wrong) {
      failure = { title: wrong, text: '' };
      return;
    }
    picking = null;
    if (editing && event.repeating) asking = true;
    else send('series');
  }

  async function send(scope) {
    saving = true;
    try {
      if (editing) await updateEvent(event.id, eventBody(form, { scope }));
      else await addEvent(eventBody(form));
      document.activeElement?.blur?.();
      onsaved();
    } catch (error) {
      failure = saveFailure(error, source);
      asking = false;
    } finally {
      saving = false;
    }
  }

  // Figma "Main view / 8 add button motion": the + button's circle grows into the whole screen
  // in 300 ms, ease-out. Its corners square off, its color turns from accent to the background,
  // and the editor fades in on it in the second half. Leaving runs it backwards into the button.
  // Opened from Edit, or with reduced motion, the editor fades in 200 ms.
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function grow(node, { from }) {
    if (still || !from) return { duration: 200, css: (t) => `opacity: ${t}` };
    const w = window.innerWidth;
    const h = window.innerHeight;
    return {
      duration: 300,
      easing: cubicOut,
      css: (t, u) => {
        const inset = [from.top * u, (w - from.right) * u, (h - from.bottom) * u, from.left * u].map((n) => `${n}px`).join(' ');
        // Round while it is small, square once it fills the screen.
        const radius = (from.width / 2) * u + 160 * t * u * u;
        return `clip-path: inset(${inset} round ${radius}px);
          background: color-mix(in srgb, var(--theme-accent) ${u * 100}%, var(--theme-background));
          --reveal: ${Math.max(0, t * 2 - 1)};`;
      }
    };
  }

  // Leaving takes the keyboard and the picker down first, so only the editor shrinks away.
  function leave() {
    document.activeElement?.blur?.();
    picking = null;
    onclose();
  }

  // A new event starts in the title with the keyboard up, once the editor has grown.
  function ready() {
    if (!editing) titleField?.focus();
  }

  function keydown(e) {
    if (e.key === 'Escape' && !asking) {
      if (picking) picking = null;
      else leave();
    }
  }
</script>

<svelte:window onkeydown={keydown} />

<div class="editor" class:raised class:picking={picking != null} role="dialog" aria-modal="true" aria-label={editing ? 'Edit event' : 'New event'} transition:grow={{ from: origin }} onintroend={ready}>
  <div class="top">
    <button type="button" class="round-button" aria-label="Close without saving" onclick={leave}><Icon name="close" /></button>
    <span class="heading">{editing ? 'Edit event' : 'New event'}</span>
    <button type="button" class="pill-button primary save" disabled={saving} onclick={save}>
      <Icon name="done" size={22} />{saving ? 'Saving' : 'Save'}
    </button>
  </div>

  {#if failure}
    <div class="failure" role="alert">
      <span class="failure-icon"><Icon name="problem" /></span>
      <div class="failure-words">
        <div class="failure-title">{failure.title}</div>
        {#if failure.text}<div class="failure-text">{failure.text}</div>{/if}
      </div>
    </div>
  {/if}

  <form class="columns" data-keyboard-group onsubmit={(e) => e.preventDefault()} onfocusin={() => (picking = null)}>
    <div class="left">
      <label class="field-label" for="editor-title">Title</label>
      <input bind:this={titleField} id="editor-title" class="box title" type="text" maxlength="200" autocomplete="off" bind:value={form.title} />

      <span class="field-label">Calendar</span>
      <div class="chips" role="radiogroup" aria-label="Calendar">
        {#each calendars as calendar (calendar.id)}
          {@const b = bubble(calendar)}
          <button
            type="button"
            class="chip"
            class:on={form.sourceId === calendar.id}
            role="radio"
            aria-checked={form.sourceId === calendar.id}
            disabled={editing && form.sourceId !== calendar.id}
            onclick={() => (form.sourceId = calendar.id)}
          >
            <span class="bubble" style:--dot={b.color}>{b.letter}</span>
            <span class="chip-name">{calendar.name}</span>
          </button>
        {/each}
      </div>

      <label class="field-label" for="editor-place">Place</label>
      <div class="box with-icon">
        <Icon name="place" />
        <input id="editor-place" type="text" maxlength="500" autocomplete="off" placeholder="Add a place" bind:value={form.location} />
      </div>

      <label class="field-label" for="editor-notes">Notes</label>
      <div class="box with-icon notes">
        <Icon name="notes" />
        <textarea id="editor-notes" maxlength="5000" placeholder="Add notes" bind:value={form.description}></textarea>
      </div>
    </div>

    <div class="right">
      <div class="all-day">
        <span>All day</span>
        <Toggle on={form.allDay} label="All day" onchange={(on) => ((form.allDay = on), (picking = null))} />
      </div>

      <span class="field-label">Starts</span>
      <div class="when">
        <button type="button" class="box pick" class:on={picking === 'start'} onclick={() => pick('start')}>
          <Icon name="today" />{shortDate(form.start)}
        </button>
        {#if !form.allDay}
          <button type="button" class="box pick" class:on={picking === 'start'} onclick={() => pick('start')}>
            <Icon name="time" />{timeText(form.start)}
          </button>
        {/if}
      </div>

      <div class="ends-label">
        <span class="field-label">Ends</span>
        <span class="length">{length}</span>
      </div>
      <div class="when">
        <button type="button" class="box pick" class:on={picking === 'end'} onclick={() => pick('end')}>
          <Icon name="today" />{shortDate(form.end)}
        </button>
        {#if !form.allDay}
          <button type="button" class="box pick" class:on={picking === 'end'} onclick={() => pick('end')}>
            <Icon name="time" />{timeText(form.end)}
          </button>
        {/if}
      </div>

      {#if editing && event.repeating}
        <div class="repeat">
          <Icon name="repeat" />
          <div>
            <div class="repeat-main">Repeats</div>
            <div class="repeat-sub">To change how it repeats, use {serviceName(source)}.</div>
          </div>
        </div>
      {/if}
    </div>
  </form>
</div>

{#if picking}
  {#key picking}
    <TimePicker
      value={picking === 'start' ? form.start : form.end}
      time={!form.allDay}
      onpick={onPick}
      ondone={() => (picking = null)}
    />
  {/key}
{/if}

{#if asking}
  <ScopeDialog
    title="Save changes to {form.title.trim()}"
    text="It repeats. Choose which ones change."
    choices={[
      {
        value: 'this',
        label: onlyThisLabel(event),
        hint: canChangeOne(source) ? 'The other repeats stay as they are' : `${serviceName(source)} can only change every repeat for now.`,
        disabled: !canChangeOne(source)
      },
      { value: 'series', label: 'Every repeat', hint: 'Every repeat, past and future' }
    ]}
    action="Save"
    busy={saving}
    onconfirm={send}
    oncancel={() => (asking = false)}
  />
{/if}

<style>
  .editor {
    position: fixed;
    inset: 0;
    z-index: 15;
    display: flex;
    flex-direction: column;
    gap: 20px;
    padding: 24px 28px var(--keyboard-space, 24px);
    background: var(--theme-background);
    overflow-y: auto;
  }

  /* The editor's content fades in while it grows out of the + button. */
  .editor > * {
    opacity: var(--reveal, 1);
  }

  /* Room for the time picker, which is as tall as the keyboard. */
  .editor.picking {
    padding-bottom: 302px;
  }

  .top {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .heading {
    font-size: 18px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .save {
    margin-left: auto;
  }

  .failure {
    display: flex;
    gap: 16px;
    padding: 16px 20px;
    border-radius: 12px;
    background: var(--theme-surface);
  }

  .failure-icon {
    color: var(--theme-error);
  }

  .failure-title {
    font-size: 17px;
    font-weight: 800;
  }

  .failure-text {
    font-size: 15px;
    font-weight: 600;
    line-height: 22px;
    color: var(--theme-muted);
  }

  .columns {
    display: grid;
    grid-template-columns: 690px 1fr;
    gap: 44px;
  }

  .left,
  .right {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }

  .field-label {
    margin: 18px 0 8px;
    font-size: 14px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .left > .field-label:first-child {
    margin-top: 0;
  }

  .box {
    display: flex;
    align-items: center;
    gap: 14px;
    min-height: 60px;
    padding: 0 18px;
    border: 2px solid transparent;
    border-radius: 12px;
    background: var(--theme-raised);
    color: var(--theme-text);
    font-size: 18px;
    font-weight: 700;
  }

  .box:focus-within,
  .box.on {
    border-color: var(--theme-accent);
    background: var(--theme-surface);
  }

  .with-icon :global(svg) {
    color: var(--theme-muted);
  }

  .box input,
  .box textarea {
    flex: 1;
    min-width: 0;
    padding: 0;
    border: 0;
    outline: none;
    background: none;
    color: inherit;
    font: inherit;
    caret-color: var(--theme-accent);
  }

  .box input::placeholder,
  .box textarea::placeholder {
    color: var(--theme-muted);
    font-weight: 600;
  }

  input.box {
    width: 100%;
    font-family: inherit;
    outline: none;
    caret-color: var(--theme-accent);
  }

  .title {
    font-size: 24px;
    font-weight: 800;
  }

  .notes {
    align-items: flex-start;
    padding-top: 17px;
    padding-bottom: 17px;
  }

  .notes textarea {
    height: 88px;
    resize: none;
    font-weight: 600;
    line-height: 24px;
  }

  .raised .notes textarea {
    height: 24px;
  }

  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
  }

  .chip {
    display: flex;
    align-items: center;
    gap: 12px;
    height: 60px;
    padding: 0 20px 0 10px;
    border: 2px solid transparent;
    border-radius: 999px;
    background: var(--theme-raised);
    font-size: 16px;
    font-weight: 700;
  }

  .chip.on {
    border-color: var(--theme-accent);
    background: var(--theme-surface);
    font-weight: 800;
  }

  .chip:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .bubble {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--dot);
    color: var(--theme-on-accent);
    font-size: 14px;
    font-weight: 800;
  }

  .all-day {
    display: flex;
    align-items: center;
    justify-content: space-between;
    min-height: 60px;
    padding: 0 18px;
    border-radius: 12px;
    background: var(--theme-raised);
    font-size: 18px;
    font-weight: 700;
  }

  .when {
    display: flex;
    gap: 10px;
  }

  .pick {
    flex: 1 1 0;
    min-width: 0;
    text-align: left;
  }

  .pick :global(svg) {
    color: var(--theme-muted);
  }

  .ends-label {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
  }

  .length {
    font-size: 14px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .repeat {
    display: flex;
    gap: 14px;
    margin-top: 22px;
    color: var(--theme-muted);
  }

  .repeat-main {
    font-size: 16px;
    font-weight: 800;
    color: var(--theme-text);
  }

  .repeat-sub {
    font-size: 14px;
    font-weight: 700;
  }

  @media (max-width: 1100px) {
    .columns {
      grid-template-columns: 1fr;
      gap: 0;
    }
  }
</style>
