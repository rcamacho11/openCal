<script>
  // "Whose calendar": one bubble per person. The chosen one has a ring, the rest are faded.
  import { initial, personColor } from '../lib/people.js';

  let { people, value, onchange } = $props();
</script>

<div class="picker" role="radiogroup" aria-label="Whose calendar">
  {#each people as person (person.id)}
    <button
      class="holder"
      class:chosen={person.id === value}
      style:--dot={personColor(person)}
      role="radio"
      aria-checked={person.id === value}
      aria-label={person.name}
      onclick={() => person.id !== value && onchange(person.id)}
    >
      <span class="bubble">{initial(person)}</span>
    </button>
  {/each}
</div>

<style>
  .picker {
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
    opacity: 0.35;
  }

  .holder.chosen {
    opacity: 1;
    background: var(--theme-surface);
    box-shadow: inset 0 0 0 2px var(--dot);
  }

  .bubble {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--dot);
    color: var(--theme-on-accent);
    font-size: 14px;
    font-weight: 800;
  }
</style>
