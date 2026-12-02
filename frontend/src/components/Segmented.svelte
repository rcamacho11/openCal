<script>
  // A row of choices in a raised pill, the chosen one on a surface with a soft shadow, like the
  // view switch. choices: [[value, label], ...].
  let { choices, value, label, onchange } = $props();
</script>

<div class="switch" role="group" aria-label={label}>
  {#each choices as [key, words] (key)}
    <button class:on={key === value} aria-pressed={key === value} onclick={() => key !== value && onchange(key)}>
      {words}
    </button>
  {/each}
</div>

<style>
  .switch {
    flex: none;
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: 999px;
    background: var(--theme-raised);
  }

  button {
    height: 44px;
    padding: 0 18px;
    border-radius: 999px;
    font-size: 15px;
    font-weight: 800;
    color: var(--theme-muted);
    white-space: nowrap;
  }

  button.on {
    background: var(--theme-surface);
    color: var(--theme-text);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12);
  }
</style>
