<script>
  // A timed event on the day grid, sized by its length (Figma day view).
  // Narrow, beside another event: the title only, on up to two lines.
  // Short: title and start time on one line. Tall: title, "7:30 AM to 8:30 AM", then the place.
  // Titles and places are text, never HTML.
  import { eventColors } from '../lib/week.js';
  import { rangeLabel } from '../lib/day.js';

  // time: the start time for the one line card. width and height in px decide the layout.
  let { event, time, width, height, past = false } = $props();

  let colors = $derived(eventColors(event));
  let narrow = $derived(width < 150);
  let short = $derived(height < 50);
</script>

<div
  class="event"
  class:past
  class:narrow
  class:two-lines={narrow && !short}
  style:--tint={colors.tint}
  style:--dot={colors.dot}
>
  <div class="title-row">
    {#if !narrow}<span class="dot"></span>{/if}
    <span class="title">{event.title}</span>
    {#if !narrow && short}<span class="time">{time}</span>{/if}
  </div>
  {#if !narrow && !short}
    <div class="time">{rangeLabel(event)}</div>
    {#if event.location && height >= 66}
      <div class="place">{event.location}</div>
    {/if}
  {/if}
</div>

<style>
  .event {
    height: 100%;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 7px 10px;
    border-radius: 12px;
    background: var(--tint);
    overflow: hidden;
  }

  .narrow {
    padding: 7px 8px;
  }

  .past {
    opacity: 0.6;
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: 6px;
    min-width: 0;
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
    font-size: 15px;
    font-weight: 700;
    line-height: 20px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .narrow .title {
    font-size: 14px;
  }

  .two-lines .title {
    white-space: normal;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
  }

  .time,
  .place {
    color: var(--theme-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .time {
    flex: none;
    font-size: 12px;
    font-weight: 800;
  }

  .place {
    font-size: 13px;
    font-weight: 700;
  }
</style>
