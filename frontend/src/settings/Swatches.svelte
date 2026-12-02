<script>
  // Person colors to pick from. The chosen one has a ring in its color and a check.
  import Icon from '../components/Icon.svelte';
  import { colorName, PERSON_COLORS } from '../lib/settings.js';

  let { value, label = 'Color', onchange, colors = PERSON_COLORS } = $props();
</script>

<div class="swatches" role="radiogroup" aria-label={label}>
  {#each colors as key (key)}
    <button
      class="holder"
      class:chosen={key === value}
      style:--dot="var(--person-{key})"
      role="radio"
      aria-checked={key === value}
      aria-label={colorName(key)}
      onclick={() => key !== value && onchange(key)}
    >
      <span class="dot">
        {#if key === value}<Icon name="done" size={20} />{/if}
      </span>
    </button>
  {/each}
</div>

<style>
  .swatches {
    flex: none;
    display: flex;
    align-items: center;
    gap: 4px;
  }

  .holder {
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border-radius: 50%;
  }

  .holder.chosen {
    box-shadow: inset 0 0 0 2px var(--dot);
  }

  .dot {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--dot);
    color: var(--theme-on-accent);
  }

  .chosen .dot {
    width: 36px;
    height: 36px;
  }
</style>
