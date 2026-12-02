<script>
  // The card of steps on "Connecting to Wi-Fi" and "Signing in": a green check for done, the
  // spinning arrows for the one in progress, a red cross for one that failed, and an empty
  // circle for the ones still to come. steps: [{ key, state, words }].
  import Icon from '../components/Icon.svelte';

  let { steps } = $props();
</script>

<ol class="steps" aria-live="polite">
  {#each steps as step (step.key)}
    <li class="step {step.state}">
      <span class="mark">
        {#if step.state === 'done'}
          <Icon name="done" size={18} />
        {:else if step.state === 'active'}
          <span class="spin"><Icon name="sync" size={18} /></span>
        {:else if step.state === 'failed'}
          <Icon name="close" size={16} />
        {/if}
      </span>
      <span class="words">{step.words}</span>
    </li>
  {/each}
</ol>

<style>
  .steps {
    margin: 0;
    padding: 24px 28px;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 40px;
    border-radius: 24px;
    background: var(--theme-surface);
  }

  .step {
    display: flex;
    align-items: center;
    gap: 18px;
    font-size: 18px;
    font-weight: 800;
  }

  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--theme-raised);
    color: var(--theme-on-accent);
  }

  .done .mark {
    background: var(--theme-success);
  }

  .active .mark {
    background: var(--theme-accent);
  }

  .failed .mark {
    background: var(--theme-error);
  }

  .waiting .words {
    color: var(--theme-muted);
  }

  .failed .words {
    color: var(--theme-error);
  }

  .spin {
    display: grid;
    animation: spin 1s linear infinite;
  }

  @keyframes spin {
    to {
      rotate: -360deg;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .spin {
      animation: none;
    }
  }
</style>
