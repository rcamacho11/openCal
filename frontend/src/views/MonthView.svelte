<script>
  // The month: a 6 week grid of 42 days, starting on the week start (FR-20). Each day shows up
  // to two events and "+N more" for the rest. Swipe left or right to move a month.
  // Events are fetched for the 42 days and again whenever `version` changes, like the week view.
  import MonthDay from '../components/MonthDay.svelte';
  import { getEvents } from '../lib/api.js';
  import { dayKey, eventsByDay } from '../lib/dates.js';
  import { monthCells, weekdayNames } from '../lib/month.js';
  import { visibleEvents } from '../lib/people.js';
  import { swipe } from '../lib/swipe.js';

  // range: monthRange for the month on screen. month: any day in that month.
  // version: the server's sync_version, or null while offline so the last events stay.
  // hidden: ids of the people whose events the person filter hides.
  // onopen: a day was tapped, so open its week. onmore: "+N more" was tapped, so open the day.
  // onpick: an event in a day was tapped, so open its details.
  let { range, month, now, version, hidden, onswipe, onopen, onmore, onpick } = $props();

  let events = $state([]);

  let rangeKey = $derived(dayKey(range.start));
  let byDay = $derived(eventsByDay(visibleEvents(events, hidden), range.days));
  let cells = $derived(monthCells(range.days, byDay, month, now));
  let weekdays = $derived(weekdayNames(range.days));

  let request = 0;
  $effect(() => {
    if (version == null) return;
    void rangeKey;
    const ask = ++request;
    getEvents(range.start, range.end)
      .then((list) => {
        if (ask === request) events = list;
      })
      .catch(() => {
        // The header shows the failure. Keep what is on screen.
      });
  });
</script>

<div class="month" use:swipe={onswipe}>
  <div class="weekdays">
    {#each weekdays as name}
      <div class="weekday">{name}</div>
    {/each}
  </div>
  <div class="grid">
    {#each cells as cell (cell.key)}
      <MonthDay {cell} {onopen} {onmore} {onpick} />
    {/each}
  </div>
</div>

<style>
  .month {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
    touch-action: pan-y;
  }

  .weekdays,
  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    column-gap: 10px;
  }

  .weekday {
    padding: 0 12px;
    font-size: 13px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .grid {
    flex: 1;
    min-height: 0;
    grid-template-rows: repeat(6, minmax(0, 1fr));
    row-gap: 8px;
  }
</style>
