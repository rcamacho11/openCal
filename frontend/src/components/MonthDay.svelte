<script>
  // One day of the month grid: the date, "+N more" beside it on a busy day, and up to two
  // events. All-day events are solid pills, timed ones a tint row with a dot. Tapping the day
  // opens its week, tapping "+N more" opens the day, and tapping an event opens its details.
  // Titles are text, never HTML.
  import { eventColors } from '../lib/week.js';
  import { found } from '../lib/found.svelte.js';

  // cell: one entry from monthCells in lib/month.js.
  let { cell, onopen, onmore, onpick } = $props();

  function open() {
    onopen?.(cell.day);
  }

  function more(event) {
    event.stopPropagation();
    onmore?.(cell.day);
  }

  function pick(e, event) {
    e.stopPropagation();
    onpick?.(event);
  }
</script>

<div
  class="day"
  class:out={!cell.inMonth}
  class:today={cell.today}
  role="button"
  tabindex="0"
  aria-label="Week of {cell.key}"
  onclick={open}
  onkeydown={(event) => (event.key === 'Enter' || event.key === ' ') && open()}
>
  <div class="top">
    <span class="date">{cell.date}</span>
    {#if cell.more > 0}
      <button class="more" onclick={more}>+{cell.more} more</button>
    {/if}
  </div>

  <div class="events">
    {#each cell.shown as event (event.id)}
      {@const colors = eventColors(event)}
      <div
        class="item event-outline"
        class:found={found.id === event.id}
        class:all-day={event.all_day}
        style:--dot={colors.dot}
        style:--tint={colors.tint}
        role="button"
        tabindex="0"
        aria-label={event.title}
        onclick={(e) => pick(e, event)}
        onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && pick(e, event)}
      >
        {#if !event.all_day}<span class="dot"></span>{/if}
        <span class="title">{event.title}</span>
      </div>
    {/each}
  </div>
</div>

<style>
  .day {
    min-width: 0;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 6px 8px;
    border-radius: 14px;
    background: var(--theme-surface);
    overflow: hidden;
    cursor: pointer;
  }

  .day.out {
    background: none;
  }

  .day.today {
    background: var(--theme-today);
  }

  .top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 30px;
    flex: none;
  }

  .date {
    padding: 0 4px;
    font-size: 18px;
    font-weight: 800;
  }

  .out .date {
    color: var(--theme-muted);
  }

  .today .date {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    padding: 0;
    border-radius: 50%;
    background: var(--theme-accent);
    color: var(--theme-on-accent);
  }

  /* The chip is small, but its tap area covers the top right of the cell to reach 48 px. */
  .more {
    position: relative;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--theme-raised);
    color: var(--theme-muted);
    font-size: 13px;
    font-weight: 800;
  }

  .more::after {
    content: '';
    position: absolute;
    inset: -12px -8px -12px -8px;
  }

  .events {
    display: flex;
    flex-direction: column;
    gap: 3px;
    min-width: 0;
  }

  .out .events {
    opacity: 0.6;
  }

  .item {
    display: flex;
    align-items: center;
    gap: 6px;
    height: 22px;
    padding: 0 8px;
    border-radius: 8px;
    background: var(--tint);
    color: var(--theme-text);
    font-size: 14px;
    font-weight: 700;
  }

  .item.all-day {
    padding: 0 10px;
    border-radius: 999px;
    background: var(--dot);
    color: var(--theme-on-accent);
    font-weight: 800;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--dot);
  }

  .title {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
</style>
