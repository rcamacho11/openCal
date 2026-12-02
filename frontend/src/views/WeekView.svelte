<script>
  // The main screen: seven day columns with their events. Swipe left or right to move a week.
  // Events are fetched for the shown week and again whenever `version` changes.
  import DayColumn from '../components/DayColumn.svelte';
  import { getEvents } from '../lib/api.js';
  import { addDays, dayKey, eventsByDay } from '../lib/dates.js';
  import { visibleEvents } from '../lib/people.js';
  import { swipe } from '../lib/swipe.js';

  // version: the server's sync_version, or null while offline so the last events stay.
  // hidden: ids of the people whose events the person filter hides.
  // onmore: a "+N more" chip was tapped, with its day. onpick: an event was tapped.
  // onadd: a day's empty space was tapped, to add an event on it.
  let { days, now, version, hidden, onswipe, onmore, onpick, onadd } = $props();

  let events = $state([]);
  let loadedFor = $state(null);

  let weekKey = $derived(dayKey(days[0]));
  let byDay = $derived(eventsByDay(visibleEvents(events, hidden), days));
  let todayKey = $derived(dayKey(now));

  let request = 0;
  $effect(() => {
    if (version == null) return;
    const key = weekKey;
    const ask = ++request;
    getEvents(days[0], addDays(days[days.length - 1], 1))
      .then((list) => {
        if (ask !== request) return;
        events = list;
        loadedFor = key;
      })
      .catch(() => {
        // The header shows the failure. Keep what is on screen.
      });
  });
</script>

<div class="week" use:swipe={onswipe}>
  {#each days as day (dayKey(day))}
    <DayColumn
      {day}
      {now}
      events={byDay.get(dayKey(day))}
      today={dayKey(day) === todayKey}
      loaded={loadedFor === weekKey}
      {onmore}
      {onpick}
      {onadd}
    />
  {/each}
</div>

<style>
  .week {
    flex: 1;
    min-height: 0;
    display: flex;
    gap: 10px;
    touch-action: pan-y;
  }
</style>
