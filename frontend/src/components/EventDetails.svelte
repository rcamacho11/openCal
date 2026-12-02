<script>
  // The event details sheet (Figma "Event details"): it slides up from the bottom over the dimmed
  // screen when an event is tapped (FR-23). Tapping outside it, Close or Escape closes it.
  // Title, place, notes and calendar names come from outside services, so they are inserted as
  // text, never HTML. Edit and Delete show only when the event's calendar is writable.
  import { fade, fly } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import { calendarOf, notesText, personOf, whenLines } from '../lib/details.js';
  import { initial, personColor } from '../lib/people.js';

  // people: GET /api/people. sources: GET /api/sources, for the calendar name and its service.
  // onedit and ondelete open the event editor (Step 21c). Without them the buttons do nothing.
  let { event, people, sources, onclose, onedit, ondelete } = $props();

  let when = $derived(whenLines(event));
  let person = $derived(personOf(event, people));
  let calendar = $derived(calendarOf(event, sources));
  let notes = $derived(notesText(event.description));
  let place = $derived(notesText(event.location));

  // Slides 250 ms, or only fades when the device asks for less motion (docs/ui-ux.md, Motion).
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const slide = (node) => (still ? fade(node, { duration: 250 }) : fly(node, { y: 400, duration: 250, opacity: 1 }));

  function keydown(e) {
    if (e.key === 'Escape') onclose();
  }
</script>

<svelte:window onkeydown={keydown} />

<div class="dim" transition:fade={{ duration: 250 }} onclick={onclose} aria-hidden="true"></div>

<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="event-title" transition:slide>
  <div class="top">
    <div class="head">
      <h2 id="event-title" class="title">{event.title}</h2>
      {#if person}
        <div class="person">
          <span class="bubble" style:--dot={personColor(person)}>{initial(person)}</span>
          <span class="name">{person.name}</span>
        </div>
      {/if}
    </div>
    <button class="close" aria-label="Close" onclick={onclose}><Icon name="close" /></button>
  </div>

  <div class="details">
    <div class="row">
      <span class="icon"><Icon name="time" /></span>
      <div class="words">
        <div class="main">{when[0]}</div>
        <div class="sub">{when[1]}</div>
      </div>
    </div>
    {#if event.repeating}
      <div class="row">
        <span class="icon"><Icon name="repeat" /></span>
        <div class="words"><div class="main">Repeats</div></div>
      </div>
    {/if}
    {#if place}
      <div class="row">
        <span class="icon"><Icon name="place" /></span>
        <div class="words"><div class="main">{place}</div></div>
      </div>
    {/if}
    {#if notes}
      <div class="row">
        <span class="icon"><Icon name="notes" /></span>
        <div class="words"><div class="main notes">{notes}</div></div>
      </div>
    {/if}
    {#if calendar}
      <div class="row calendar">
        <span class="icon"><Icon name="today" /></span>
        <span class="main">{calendar.name}</span>
        {#if calendar.source_label}<span class="chip">{calendar.source_label}</span>{/if}
      </div>
    {/if}
  </div>

  <div class="actions">
    {#if event.writable}
      <button class="button primary" onclick={() => onedit?.(event)}><Icon name="edit" size={22} />Edit</button>
      <button class="button secondary" onclick={() => ondelete?.(event)}><Icon name="remove" size={22} />Delete</button>
    {:else}
      <div class="read-only"><Icon name="private" />Read only</div>
    {/if}
  </div>
</div>

<style>
  .dim {
    position: fixed;
    inset: 0;
    z-index: 10;
    background: var(--theme-background);
    opacity: 0.6;
  }

  .sheet {
    position: fixed;
    z-index: 11;
    bottom: 0;
    left: 50%;
    translate: -50% 0;
    width: min(720px, 100vw);
    max-height: 90vh;
    display: flex;
    flex-direction: column;
    gap: 22px;
    padding: 24px 32px 28px;
    border: 1px solid var(--theme-line);
    border-bottom: 0;
    border-radius: 20px 20px 0 0;
    background: var(--theme-surface);
  }

  .top {
    display: flex;
    align-items: flex-start;
    gap: 16px;
  }

  .head {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .title {
    margin: 0;
    font-size: 28px;
    font-weight: 800;
    line-height: 36px;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }

  .person {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .bubble {
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: var(--dot);
    color: var(--theme-on-accent);
    font-size: 13px;
    font-weight: 800;
  }

  .name {
    font-size: 17px;
    font-weight: 700;
  }

  .close {
    flex: none;
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    background: var(--theme-raised);
  }

  /* Long notes scroll inside the sheet, so the title and the buttons stay on screen. */
  .details {
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .row {
    display: flex;
    align-items: flex-start;
    gap: 16px;
  }

  .row.calendar {
    align-items: center;
  }

  .icon {
    flex: none;
    color: var(--theme-muted);
  }

  .words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .main {
    font-size: 18px;
    font-weight: 700;
    line-height: 24px;
    overflow-wrap: anywhere;
  }

  .notes {
    font-weight: 400;
    white-space: pre-line;
  }

  .sub {
    font-size: 16px;
    line-height: 22px;
    color: var(--theme-muted);
  }

  .chip {
    flex: none;
    display: grid;
    place-items: center;
    height: 28px;
    padding: 0 12px;
    border-radius: 999px;
    background: var(--theme-raised);
    font-size: 13px;
    font-weight: 800;
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 12px;
    padding-top: 4px;
  }

  .button {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 52px;
    padding: 0 26px;
    border-radius: 999px;
    font-size: 16px;
    font-weight: 800;
    transition: scale 100ms;
  }

  .button:active,
  .close:active {
    scale: 0.92;
  }

  .primary {
    background: var(--theme-accent);
    color: var(--theme-on-accent);
  }

  .secondary {
    background: var(--theme-raised);
  }

  .read-only {
    display: flex;
    align-items: center;
    gap: 16px;
    height: 32px;
    font-size: 16px;
    font-weight: 700;
    color: var(--theme-muted);
  }
</style>
