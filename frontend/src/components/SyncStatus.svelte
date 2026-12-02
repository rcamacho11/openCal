<script>
  // Dot plus words. The dot never moves or pulses, and the words always say what is going on.
  import Icon from './Icon.svelte';

  let { tone, words, chevron = false } = $props();
</script>

<div class="sync" role="status">
  <span class="dot" style:background="var(--theme-{tone})"></span>
  <span class="words">{words}</span>
  {#if chevron}
    <span class="chevron"><Icon name="forward" size={16} /></span>
  {/if}
</div>

<style>
  .sync {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    font-weight: 700;
  }

  .dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    flex: none;
  }

  .chevron {
    color: var(--theme-muted);
  }
</style>
