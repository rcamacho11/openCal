<script>
  // One Person bubble per person, on the right of the toolbar. A tap shows or hides their events.
  // Shown: a ring of 3 px surface plus 2 px dot color. Hidden: 40% opacity, no ring (Figma symbols).
  import { initial, personColor } from '../lib/people.js';

  let { people, ontoggle } = $props();
</script>

<div class="people" role="group" aria-label="People">
  {#each people as person (person.id)}
    <button
      class="holder"
      class:hidden={!person.visible}
      style:--dot={personColor(person)}
      aria-pressed={person.visible}
      aria-label={person.visible ? `${person.name}, shown` : `${person.name}, hidden`}
      onclick={() => ontoggle(person)}
    >
      <span class="bubble">{initial(person)}</span>
    </button>
  {/each}
</div>

<style>
  .people {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .holder {
    display: grid;
    place-items: center;
    width: 54px;
    height: 54px;
    border-radius: 50%;
    background: var(--theme-surface);
    box-shadow: inset 0 0 0 2px var(--dot);
  }

  .holder.hidden {
    background: none;
    box-shadow: none;
    opacity: 0.4;
  }

  .bubble {
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border-radius: 50%;
    background: var(--dot);
    color: var(--theme-on-accent);
    font-size: 17px;
    font-weight: 800;
  }
</style>
