<script>
  // The row under the header: back, "Today", forward and the range title, with the people bar
  // on the right. The title has its own box between the buttons and the people bar, and when
  // the view changes the old title slides out of it and the new one in, the same way as the
  // calendar, so it never passes behind them (docs/ui-ux.md, Motion).
  import Icon from './Icon.svelte';
  import PeopleBar from './PeopleBar.svelte';
  import { slidePane } from '../lib/viewSlide.js';

  let { title, view, step = () => 0, people, onback, ontoday, onforward, ontoggleperson } = $props();
</script>

<div class="toolbar">
  <div class="range">
    <button class="icon-button" aria-label="Back" onclick={onback}><Icon name="back" /></button>
    <button class="today" onclick={ontoday}>Today</button>
    <button class="icon-button" aria-label="Forward" onclick={onforward}><Icon name="forward" /></button>
  </div>
  <div class="title-box">
    {#key view}
      <h1 in:slidePane={{ step }} out:slidePane={{ step, out: true }}>{title}</h1>
    {/key}
  </div>
  <PeopleBar {people} ontoggle={ontoggleperson} />
</div>

<style>
  .toolbar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 54px;
  }

  .range {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .icon-button {
    display: grid;
    place-items: center;
    width: 52px;
    height: 52px;
    border-radius: 50%;
    background: var(--theme-raised);
  }

  .today {
    height: 48px;
    padding: 0 22px;
    border-radius: 999px;
    background: var(--theme-raised);
    font-size: 15px;
    font-weight: 800;
  }

  /* Old and new titles share one cell while they pass, and nothing outside the box shows. */
  .title-box {
    flex: 1;
    min-width: 0;
    align-self: stretch;
    display: grid;
    align-items: center;
    overflow: hidden;
  }

  h1 {
    grid-area: 1 / 1;
    margin: 0;
    padding-left: 8px;
    font-size: 28px;
    font-weight: 800;
    white-space: nowrap;
  }
</style>
