<script>
  // The layout every setup and add a calendar screen shares (Figma "Setup", "Import" and
  // "Sign in"): a top bar with back, where you are, an optional chip and close; then the words
  // on the left (title, lead, a hint and buttons) and the controls on the right.
  // `brand` shows the openCal name instead of back, for the first screen a wall shows.
  // `step` ("Step 2 of 5") sits on the right, for the SD card installer.
  import Icon from '../components/Icon.svelte';

  let {
    where = '',
    tag = null,
    brand = false,
    onback = null,
    onclose = null,
    step = '',
    title,
    lead = '',
    hint = null,
    actions = null,
    children
  } = $props();
</script>

<div class="flow">
  <div class="top-bar">
    <div class="top-left">
      {#if brand}
        <span class="app-icon" aria-hidden="true">
          <svg width="22" height="22" viewBox="0 0 24 24">
            <circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="2" />
            <path d="M12 4 A8 8 0 0 0 12 20 Z" fill="currentColor" />
          </svg>
        </span>
        <span class="name">openCal</span>
      {:else}
        {#if onback}
          <button class="round-button" aria-label="Back" onclick={onback}><Icon name="back" /></button>
        {/if}
        <span class="where">{where}</span>
        {#if tag}<span class="tag">{tag}</span>{/if}
      {/if}
    </div>
    {#if onclose}
      <button class="round-button" aria-label="Close" onclick={onclose}><Icon name="close" /></button>
    {:else if step}
      <span class="step">{step}</span>
    {/if}
  </div>

  <div class="body">
    <div class="words">
      <h1>{title}</h1>
      {#if lead}<p class="lead">{lead}</p>{/if}
      {#if hint}<div class="hint">{@render hint()}</div>{/if}
      {#if actions}<div class="actions">{@render actions()}</div>{/if}
    </div>
    <div class="controls">
      {@render children()}
    </div>
  </div>
</div>

<style>
  .flow {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
  }

  .top-bar {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    min-height: 52px;
  }

  .top-left {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .app-icon {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 10px;
    background: var(--theme-accent);
    color: var(--theme-on-accent);
  }

  .name {
    font-size: 24px;
    font-weight: 800;
  }

  .step {
    font-size: 15px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .where {
    font-size: 18px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .body {
    flex: 1;
    min-height: 0;
    display: flex;
    align-items: center;
    gap: 80px;
  }

  .words {
    flex: none;
    width: 430px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  h1 {
    margin: 0;
    font-size: 36px;
    font-weight: 800;
    line-height: 44px;
  }

  .lead {
    margin: 0;
    font-size: 17px;
    line-height: 26px;
    color: var(--theme-muted);
  }

  .hint {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 8px;
    font-size: 15px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .actions {
    display: flex;
    align-items: center;
    gap: 12px;
    margin-top: 16px;
  }

  .controls {
    flex: 1;
    min-width: 0;
    max-height: 100%;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
</style>
