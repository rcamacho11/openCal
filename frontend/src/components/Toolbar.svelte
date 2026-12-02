<script>
  // The row under the header: back, "Today", forward and the range title. The people bar on the
  // right comes with the person filter (step 17).
  import Icon from './Icon.svelte';

  let { title, onback, ontoday, onforward } = $props();
</script>

<div class="toolbar">
  <div class="range">
    <button class="icon-button" aria-label="Back" onclick={onback}><Icon name="back" /></button>
    <button class="today" onclick={ontoday}>Today</button>
    <button class="icon-button" aria-label="Forward" onclick={onforward}><Icon name="forward" /></button>
    <h1>{title}</h1>
  </div>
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

  h1 {
    margin: 0 0 0 16px;
    font-size: 28px;
    font-weight: 800;
  }
</style>
