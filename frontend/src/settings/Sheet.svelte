<script>
  // A settings sheet: it slides up from the bottom over the dimmed screen, like event details.
  // The title row has the content of `head` and a Close button. Tapping outside, Close or Escape
  // closes it.
  import { fade, fly } from 'svelte/transition';
  import Icon from '../components/Icon.svelte';

  let { label, head, children, onclose } = $props();

  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  const slide = (node) => (still ? fade(node, { duration: 250 }) : fly(node, { y: 400, duration: 250, opacity: 1 }));

  function keydown(e) {
    if (e.key === 'Escape') onclose();
  }
</script>

<svelte:window onkeydown={keydown} />

<div class="dim" transition:fade={{ duration: 250 }} onclick={onclose} aria-hidden="true"></div>

<div class="sheet" role="dialog" aria-modal="true" aria-label={label} transition:slide>
  <div class="title-row">
    {@render head()}
    <button class="round-button close" aria-label="Close" onclick={onclose}><Icon name="close" /></button>
  </div>
  <div class="body">
    {@render children()}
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
    /* Sits on top of the keyboard while a field in it is being typed in. */
    bottom: var(--keyboard-height, 0px);
    left: 50%;
    translate: -50% 0;
    width: min(720px, 100vw);
    max-height: calc(94vh - var(--keyboard-height, 0px));
    display: flex;
    flex-direction: column;
    padding: 24px 32px 28px;
    border: 1px solid var(--theme-line);
    border-bottom: 0;
    border-radius: 20px 20px 0 0;
    background: var(--theme-surface);
  }

  .title-row {
    display: flex;
    align-items: center;
    gap: 14px;
  }

  .close {
    margin-left: auto;
  }

  .body {
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
  }
</style>
