<script>
  // Event card from Figma: tint fill, time, dot and title, place. Past events today show at 60%.
  // Titles and places are text, never HTML.
  import { eventColors } from '../lib/week.js';
  import { found } from '../lib/found.svelte.js';

  let { event, time, past = false } = $props();

  let colors = $derived(eventColors(event));
</script>

<div class="card event-outline" class:found={found.id === event.id} class:past style:--tint={colors.tint} style:--dot={colors.dot}>
  <div class="time">{time}</div>
  <div class="title-row">
    <span class="dot"></span>
    <span class="title">{event.title}</span>
  </div>
  {#if event.location}
    <div class="place">{event.location}</div>
  {/if}
</div>

<style>
  .card {
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 9px 10px;
    border-radius: 14px;
    background: var(--tint);
  }

  .past {
    opacity: 0.6;
  }

  .time,
  .place {
    color: var(--theme-muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .time {
    font-size: 12px;
    font-weight: 800;
  }

  .place {
    font-size: 13px;
    font-weight: 700;
  }

  .title-row {
    display: flex;
    gap: 6px;
  }

  .dot {
    flex: none;
    width: 8px;
    height: 8px;
    margin-top: 6px;
    border-radius: 50%;
    background: var(--dot);
  }

  .title {
    min-width: 0;
    font-size: 15px;
    font-weight: 700;
    line-height: 20px;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }
</style>
