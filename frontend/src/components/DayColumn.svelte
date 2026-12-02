<script>
  // One day of the week view: the day header, all-day pills, then event cards in time order.
  // Whatever doesn't fit becomes "+N more", which opens this day in the day view.
  import { onMount, tick } from 'svelte';
  import EventCard from './EventCard.svelte';
  import { found } from '../lib/found.svelte.js';
  import { dayHeader, eventColors, fitCount, isPast, timeLabel } from '../lib/week.js';

  // The more chip is 26 px tall, plus the 6 px gap above it.
  const CHIP_ROOM = 32;

  // onpick: an event was tapped, so open its details. onadd: the empty part of the day was
  // tapped, so open a new event on it. Without onadd (no writable calendar) the tap does nothing.
  let { day, events, today = false, now, loaded = true, onmore, onpick, onadd } = $props();

  // Only a tap on the day's empty space, not on an event or the more chip.
  function tapBody(e) {
    if (onadd && (e.target === body || e.target.classList?.contains('empty'))) onadd(day);
  }

  let head = $derived(dayHeader(day));
  let limit = $state(Infinity);
  let shown = $derived(events.slice(0, limit));
  let hidden = $derived(events.length - shown.length);
  let body;

  // Show everything, measure, then keep what fits with room for the chip.
  let fitting = 0;
  async function fit() {
    const mine = ++fitting;
    limit = Infinity;
    await tick();
    if (!body || mine !== fitting) return;
    const items = [...body.querySelectorAll('[data-item]')];
    limit = fitCount(items.map((el) => el.offsetTop + el.offsetHeight), body.clientHeight, CHIP_ROOM);
  }

  $effect(() => {
    void events;
    fit();
  });

  onMount(() => {
    const observer = new ResizeObserver(() => fit());
    observer.observe(body);
    return () => observer.disconnect();
  });
</script>

<section class="column" class:today aria-label="{head.weekday} {head.date}">
  <div class="head">
    <div class="weekday">{head.weekday}</div>
    <div class="date">{head.date}</div>
  </div>

  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="body" class:addable={!!onadd} bind:this={body} onclick={tapBody}>
    {#each shown as event (event.id)}
      <div data-item class="item" role="button" tabindex="0" onclick={() => onpick?.(event)} onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && onpick?.(event)}>
        {#if event.all_day}
          <div class="pill event-outline" class:found={found.id === event.id} style:--dot={eventColors(event).dot}>{event.title}</div>
        {:else}
          <EventCard {event} time={timeLabel(event, day)} past={isPast(event, day, now)} />
        {/if}
      </div>
    {/each}
    {#if hidden > 0}
      <button class="more" onclick={() => onmore?.(day)}>+{hidden} more</button>
    {:else if loaded && events.length === 0}
      <div class="empty">Nothing planned</div>
    {/if}
  </div>
</section>

<style>
  .column {
    flex: 1 1 0;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 12px 8px;
    border-radius: 20px;
    background: var(--theme-surface);
    overflow: hidden;
  }

  .column.today {
    background: var(--theme-today);
  }

  .head {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 4px;
  }

  .weekday {
    font-size: 13px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .date {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    font-size: 22px;
    font-weight: 800;
  }

  .today .weekday {
    color: var(--theme-accent);
  }

  .today .date {
    background: var(--theme-accent);
    color: var(--theme-on-accent);
  }

  .body {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
    overflow: hidden;
  }

  .item,
  .addable {
    cursor: pointer;
  }

  .pill {
    padding: 6px 12px;
    border-radius: 999px;
    background: var(--dot);
    color: var(--theme-on-accent);
    font-size: 14px;
    font-weight: 800;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .more {
    align-self: center;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--theme-raised);
    color: var(--theme-muted);
    font-size: 13px;
    font-weight: 800;
  }

  .empty {
    padding-top: 2px;
    text-align: center;
    font-size: 13px;
    font-weight: 700;
    color: var(--theme-muted);
  }
</style>
