<script>
  // The main screen: seven day columns with their events. Swipe left or right to move a week.
  // Events are fetched for the shown week and again whenever `version` changes.
  import DayColumn from '../components/DayColumn.svelte';
  import { getEvents } from '../lib/api.js';
  import { addDays, dayKey, eventsByDay } from '../lib/dates.js';
  import { swipe } from '../lib/swipe.js';

  // version: the server's sync_version, or null while offline so the last events stay.
  let { days, now, version, onswipe } = $props();

  let events = $state([]);
  let loadedFor = $state(null);

  let weekKey = $derived(dayKey(days[0]));
  let byDay = $derived(eventsByDay(events, days));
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
