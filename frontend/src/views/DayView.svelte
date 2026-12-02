<script>
  // Day by person: one column per shown person for one day, on an hour grid (FR-20).
  // All-day events sit in the row under the names, timed ones on the grid by their hours, and
  // ones after the last hour in a chip at the bottom. Swipe left or right to move a day.
  // Events are fetched for the day and again whenever `version` changes, like the week view.
  import DayEvent from '../components/DayEvent.svelte';
  import { found } from '../lib/found.svelte.js';
  import { getEvents } from '../lib/api.js';
  import { addDays, dayKey, eventsByDay } from '../lib/dates.js';
  import {
    columnOf,
    dayColumns,
    firstHour,
    hourLabel,
    isAllDayOn,
    LAST_HOUR,
    laterLabel,
    MIN_EVENT_PX,
    placeTimed
  } from '../lib/day.js';
  import { visibleEvents } from '../lib/people.js';
  import { swipe } from '../lib/swipe.js';
  import { eventColors, isPast, timeLabel } from '../lib/week.js';

  // The gutter is 50 px plus the 10 px gap, 60 px in all like the Figma frame.
  const GUTTER = 60;
  const GAP = 10;
  const ALLDAY_ROW = 34;

  // version: the server's sync_version, or null while offline so the last events stay.
  // hidden: ids of the people whose events the person filter hides.
  // onpick: an event was tapped, so open its details.
  let { day, now, version, people, hidden, onswipe, onpick } = $props();

  let events = $state([]);
  let loadedFor = $state(null);
  let width = $state(0);
  let gridHeight = $state(0);

  let key = $derived(dayKey(day));
  let today = $derived(key === dayKey(now));
  let shown = $derived(eventsByDay(visibleEvents(events, hidden), [day]).get(key));
  // The grid's first hour depends only on start times, so it is worked out before the height
  // of an hour, which the shortest drawn event needs.
  let first = $derived(firstHour([placeTimed(shown, day)]));
  let hourHeight = $derived(gridHeight / (LAST_HOUR - first));
  let minHours = $derived(hourHeight > 0 ? MIN_EVENT_PX / hourHeight : 0.5);
  let columns = $derived(
    dayColumns(people, shown).map((column) => {
      const mine = shown.filter((e) => columnOf(e, people) === column.key);
      return {
        ...column,
        allDay: mine.filter((e) => isAllDayOn(e, day)),
        ...placeTimed(mine, day, minHours),
        empty: mine.length === 0
      };
    })
  );
  let hours = $derived(Array.from({ length: LAST_HOUR - first + 1 }, (_, i) => first + i));
  let columnWidth = $derived((width - GUTTER - GAP * (columns.length - 1)) / Math.max(columns.length, 1));
  let allDayRows = $derived(Math.max(1, ...columns.map((c) => c.allDay.length)));
  let nowHour = $derived(today ? now.getHours() + now.getMinutes() / 60 : null);
  let showNow = $derived(nowHour != null && nowHour >= first && nowHour <= LAST_HOUR);

  const y = (hour) => (hour - first) * hourHeight;

  let request = 0;
  $effect(() => {
    if (version == null) return;
    const asked = key;
    const ask = ++request;
    getEvents(day, addDays(day, 1))
      .then((list) => {
        if (ask !== request) return;
        events = list;
        loadedFor = asked;
      })
      .catch(() => {
        // The header shows the failure. Keep what is on screen.
      });
  });
</script>

{#if columns.length === 0}
  <div class="nobody" use:swipe={onswipe}>Everyone is hidden. Tap a bubble to show someone.</div>
{:else}
  <div
    class="day"
    use:swipe={onswipe}
    bind:clientWidth={width}
    style:--columns={columns.length}
    style:--allday-height="{allDayRows * ALLDAY_ROW}px"
  >
    <div class="gutter allday-label">All day</div>
    <div class="gutter hours" bind:clientHeight={gridHeight}>
      {#each hours as hour (hour)}
        <span class="hour" style:top="{y(hour)}px">{hourLabel(hour)}</span>
      {/each}
    </div>

    {#each columns as column, i (column.key)}
      <section class="column" class:today style:grid-column={i + 2} aria-label={column.name}></section>

      <div class="person" style:grid-column={i + 2}>
        <span class="bubble" style:--dot={column.color}>{column.letter}</span>
        <span class="name">{column.name}</span>
      </div>

      <div class="allday" style:grid-column={i + 2}>
        {#each column.allDay as event (event.id)}
          <div
            class="pill event-outline"
            class:found={found.id === event.id}
            style:--dot={eventColors(event).dot}
            role="button"
            tabindex="0"
            onclick={() => onpick?.(event)}
            onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && onpick?.(event)}
          >
            {event.title}
          </div>
        {/each}
      </div>

      <div class="grid" style:grid-column={i + 2}>
        {#each hours as hour (hour)}
          <div class="line" style:top="{y(hour)}px"></div>
        {/each}
        {#if column.empty && loadedFor === key}
          <div class="empty" style:top="{y(first + 0.5)}px">Nothing planned</div>
        {/if}
        {#each column.placed as p (p.event.id)}
          {@const laneWidth = (columnWidth - 16 - 4 * (p.lanes - 1)) / p.lanes}
          {@const height = (Math.min(p.end, LAST_HOUR) - p.start) * hourHeight - 2}
          <div
            class="slot event-outline"
            class:found={found.id === p.event.id}
            style:top="{y(p.start) + 1}px"
            style:height="{height}px"
            style:left="{8 + p.lane * (laneWidth + 4)}px"
            style:width="{laneWidth}px"
            role="button"
            tabindex="0"
            onclick={() => onpick?.(p.event)}
            onkeydown={(e) => (e.key === 'Enter' || e.key === ' ') && onpick?.(p.event)}
          >
            <DayEvent
              event={p.event}
              time={timeLabel(p.event, day)}
              width={laneWidth}
              {height}
              past={isPast(p.event, day, now)}
            />
          </div>
        {/each}
      </div>

      {#if column.later.length}
        <div class="later" style:grid-column={i + 2}>
          <span class="chip">{laterLabel(column.later)}</span>
        </div>
      {/if}
    {/each}

    {#if showNow}
      <div class="now-row">
        <div class="now" style:top="{y(nowHour)}px"><span class="now-dot"></span></div>
      </div>
    {/if}
  </div>
{/if}

<style>
  .day {
    flex: 1;
    min-height: 0;
    display: grid;
    grid-template-columns: 50px repeat(var(--columns), minmax(0, 1fr));
    grid-template-rows: 56px var(--allday-height) 12px minmax(0, 1fr) 40px;
    column-gap: 10px;
    touch-action: pan-y;
  }

  .nobody {
    flex: 1;
    display: grid;
    place-items: center;
    font-size: 15px;
    font-weight: 700;
    color: var(--theme-muted);
    touch-action: pan-y;
  }

  .column {
    grid-row: 1 / -1;
    border-radius: 20px;
    background: var(--theme-surface);
  }

  .column.today {
    background: var(--theme-today);
  }

  .gutter {
    grid-column: 1;
    font-size: 12px;
    font-weight: 800;
    color: var(--theme-muted);
    text-align: right;
    padding-right: 2px;
  }

  .allday-label {
    grid-row: 2;
    align-self: center;
  }

  .hours {
    grid-row: 4;
    position: relative;
  }

  .hour {
    position: absolute;
    right: 2px;
    transform: translateY(-50%);
    white-space: nowrap;
  }

  .person {
    grid-row: 1;
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 10px;
    min-width: 0;
    padding: 0 8px;
  }

  .bubble {
    flex: none;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--dot);
    color: var(--theme-on-accent);
    font-size: 15px;
    font-weight: 800;
  }

  .name {
    min-width: 0;
    font-size: 18px;
    font-weight: 800;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .allday {
    grid-row: 2;
    display: flex;
    flex-direction: column;
    justify-content: center;
    gap: 6px;
    padding: 0 8px;
    min-width: 0;
  }

  .pill {
    flex: none;
    height: 28px;
    line-height: 28px;
    padding: 0 12px;
    border-radius: 999px;
    background: var(--dot);
    color: var(--theme-on-accent);
    font-size: 14px;
    font-weight: 800;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    cursor: pointer;
  }

  .grid {
    grid-row: 4;
    position: relative;
    min-width: 0;
  }

  .line {
    position: absolute;
    left: 8px;
    right: 8px;
    height: 1px;
    background: var(--theme-line);
  }

  .empty {
    position: absolute;
    left: 0;
    right: 0;
    transform: translateY(-50%);
    text-align: center;
    font-size: 13px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .slot {
    position: absolute;
    border-radius: 12px;
    cursor: pointer;
  }

  .later {
    grid-row: 5;
    display: flex;
    align-items: flex-end;
    justify-content: center;
    padding: 0 8px 8px;
    min-width: 0;
  }

  .chip {
    max-width: 100%;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--theme-raised);
    color: var(--theme-muted);
    font-size: 13px;
    font-weight: 800;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .now-row {
    grid-column: 1 / -1;
    grid-row: 4;
    position: relative;
    pointer-events: none;
  }

  .now {
    position: absolute;
    left: 54px;
    right: 0;
    height: 2px;
    transform: translateY(-50%);
    background: var(--theme-accent);
  }

  .now-dot {
    position: absolute;
    left: 0;
    top: 50%;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    transform: translateY(-50%);
    background: var(--theme-accent);
  }
</style>
