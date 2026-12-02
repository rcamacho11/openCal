<script>
  // A row of choices in a raised pill. The chosen one sits on a thumb, a surface with a soft
  // shadow. Picking another choice stretches the thumb toward it: the leading edge gets there
  // first and the trailing edge catches up (docs/ui-ux.md, Motion; Figma "Main view / 6 view
  // switch motion" and "Settings / 9 switch motion"). With reduced motion the thumb jumps.
  // choices: [[value, label], ...].
  import { untrack } from 'svelte';
  import { prefersReducedMotion, thumbStep, thumbTransition } from '../lib/viewSlide.js';

  let { choices, value, label, onchange } = $props();

  const THEME_FADE = 'background-color 1.5s ease, box-shadow 1.5s ease';

  // The thumb is placed by its left and right edges, so each edge can move at its own speed.
  let track = $state();
  let segments = $state({});
  let edges = $state(null);
  let step = $state(0);
  let shown = value;

  function measure() {
    const el = segments[value];
    if (!el || !track) {
      edges = null;
      return;
    }
    edges = { left: el.offsetLeft, right: track.clientWidth - el.offsetLeft - el.offsetWidth };
  }

  $effect(() => {
    step = thumbStep(
      choices.map(([key]) => key),
      shown,
      value,
      untrack(() => step)
    );
    shown = value;
    measure();
  });

  // The slide, and the color fade a theme change gives everything else (app.css, theme-fade).
  let transition = $derived(
    [thumbTransition(step, prefersReducedMotion()), THEME_FADE].filter((t) => t !== 'none').join(', ')
  );

  // When the words change size (the font loads, the switch first shows), put the thumb there
  // at once instead of sliding it.
  $effect(() => {
    if (!track || typeof ResizeObserver === 'undefined') return;
    const watch = new ResizeObserver(() => {
      step = 0;
      measure();
    });
    watch.observe(track);
    return () => watch.disconnect();
  });
</script>

<div class="switch" role="group" aria-label={label} bind:this={track}>
  {#if edges}
    <span
      class="switch-thumb"
      style:left="{edges.left}px"
      style:right="{edges.right}px"
      style:transition={transition}
    ></span>
  {/if}
  {#each choices as [key, words] (key)}
    <button
      bind:this={segments[key]}
      class:on={key === value}
      aria-pressed={key === value}
      onclick={() => key !== value && onchange(key)}
    >
      {words}
    </button>
  {/each}
</div>

<style>
  .switch {
    position: relative;
    flex: none;
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: 999px;
    background: var(--theme-raised);
  }

  .switch-thumb {
    position: absolute;
    top: 4px;
    bottom: 4px;
    border-radius: 999px;
    background: var(--theme-surface);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }

  button {
    position: relative;
    height: 44px;
    padding: 0 18px;
    border-radius: 999px;
    font-size: 15px;
    font-weight: 800;
    color: var(--theme-muted);
    white-space: nowrap;
  }

  button.on {
    color: var(--theme-text);
  }
</style>
