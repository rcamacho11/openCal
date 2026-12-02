<script>
  // A Person bubble: the person's letter on their color. Null person is the slate "Unassigned".
  import { initial, personColor } from '../lib/people.js';

  let { person = null, size = 44 } = $props();
</script>

<span
  class="bubble"
  style:--dot={person ? personColor(person) : 'var(--person-slate)'}
  style:--size="{size}px"
  aria-hidden="true">{person ? initial(person) : '?'}</span
>

<style>
  .bubble {
    flex: none;
    display: grid;
    place-items: center;
    width: var(--size);
    height: var(--size);
    border-radius: 50%;
    background: var(--dot);
    color: var(--theme-on-accent);
    font-size: calc(var(--size) * 0.4);
    font-weight: 800;
  }
</style>
