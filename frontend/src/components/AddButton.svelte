<script>
  // The + button at the bottom right of the main views (Figma "Main view / 7 add button"). It
  // shows only when a calendar has editing turned on, and opens the event editor for a new
  // event. It passes its own place on screen, so the editor can grow out of it
  // ("Main view / 8 add button motion").
  import { fade } from 'svelte/transition';
  import Icon from './Icon.svelte';

  let { onadd } = $props();
  let button;
</script>

<button
  bind:this={button}
  class="add"
  aria-label="Add event"
  transition:fade={{ duration: 150 }}
  onclick={() => onadd(button.getBoundingClientRect())}
>
  <Icon name="add" size={28} />
</button>

<style>
  /* 12 px in from the calendar's bottom right corner, inside the screen's 28 and 24 px padding. */
  .add {
    position: fixed;
    right: 40px;
    bottom: 36px;
    z-index: 5;
    display: grid;
    place-items: center;
    width: 64px;
    height: 64px;
    border-radius: 50%;
    background: var(--theme-accent);
    color: var(--theme-on-accent);
    transition: scale 100ms;
  }

  .add:active {
    scale: 0.92;
  }
</style>
