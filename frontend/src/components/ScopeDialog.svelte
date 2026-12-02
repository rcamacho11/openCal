<script>
  // The confirm dialog for saving a repeating event and for deleting any event (Figma "Event
  // editor / 4 save repeating" and "5 delete confirm"). For a repeating event it asks which ones:
  // only this one, or every repeat. A choice the service can't do shows at 40% with why, and the
  // other is picked. It fades in 150 ms over the dimmed screen (docs/ui-ux.md, Motion). While the
  // change is sent its button waits, and if it fails the dialog stays with a plain message.
  import { untrack } from 'svelte';
  import { fade } from 'svelte/transition';
  import Icon from './Icon.svelte';

  // choices: [{ value, label, hint, disabled }] or empty for a plain confirm.
  // action: the button's word ("Save" or "Delete"). danger: a red button for Delete.
  let { title, text, choices = [], action, danger = false, busy = false, error = null, onconfirm, oncancel } = $props();

  let scope = $state(untrack(() => choices.find((c) => !c.disabled && c.value === 'series')?.value ?? choices.find((c) => !c.disabled)?.value ?? 'series'));

  function keydown(e) {
    if (e.key === 'Escape' && !busy) oncancel();
  }
</script>

<svelte:window onkeydown={keydown} />

<div class="dim" transition:fade={{ duration: 150 }} onclick={() => !busy && oncancel()} aria-hidden="true"></div>

<div class="dialog" role="alertdialog" aria-modal="true" aria-labelledby="scope-title" transition:fade={{ duration: 150 }}>
  <h2 id="scope-title">{title}</h2>
  <p class="text">{text}</p>

  {#if choices.length}
    <div class="choices" role="radiogroup" aria-label="Which ones">
      {#each choices as choice (choice.value)}
        <button
          type="button"
          class="choice"
          class:on={scope === choice.value}
          role="radio"
          aria-checked={scope === choice.value}
          disabled={choice.disabled || busy}
          onclick={() => (scope = choice.value)}
        >
          <span class="mark">{#if scope === choice.value}<Icon name="done" size={18} />{/if}</span>
          <span class="words">
            <span class="label">{choice.label}</span>
            <span class="hint">{choice.hint}</span>
          </span>
        </button>
      {/each}
    </div>
  {/if}

  {#if error}
    <p class="error" role="alert"><Icon name="problem" size={20} />{error}</p>
  {/if}

  <div class="buttons">
    <button type="button" class="pill-button primary" class:danger disabled={busy} onclick={() => onconfirm(scope)}>
      <Icon name={danger ? 'remove' : 'done'} size={22} />{busy ? (danger ? 'Deleting' : 'Saving') : action}
    </button>
    <button type="button" class="pill-button" disabled={busy} onclick={oncancel}>Cancel</button>
  </div>
</div>

<style>
  .dim {
    position: fixed;
    inset: 0;
    z-index: 30;
    background: var(--theme-background);
    opacity: 0.6;
  }

  .dialog {
    position: fixed;
    z-index: 31;
    bottom: 0;
    left: 50%;
    translate: -50% 0;
    width: min(720px, 100vw);
    display: flex;
    flex-direction: column;
    gap: 16px;
    padding: 32px 32px 28px;
    border: 1px solid var(--theme-line);
    border-bottom: 0;
    border-radius: 20px 20px 0 0;
    background: var(--theme-surface);
  }

  h2 {
    margin: 0;
    font-size: 26px;
    font-weight: 800;
    line-height: 34px;
    overflow-wrap: anywhere;
  }

  .text {
    margin: 0;
    font-size: 16px;
    line-height: 24px;
    color: var(--theme-muted);
  }

  .choices {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  .choice {
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 72px;
    padding: 12px 18px;
    border-radius: 12px;
    background: var(--theme-raised);
    text-align: left;
  }

  .choice:disabled:not(.on) {
    opacity: 0.4;
    cursor: default;
  }

  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border: 2px solid var(--theme-line);
    border-radius: 50%;
  }

  .on .mark {
    border-color: var(--theme-accent);
    background: var(--theme-accent);
    color: var(--theme-on-accent);
  }

  .words {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .label {
    font-size: 17px;
    font-weight: 800;
  }

  .hint {
    font-size: 14px;
    font-weight: 600;
    color: var(--theme-muted);
  }

  .error {
    display: flex;
    align-items: center;
    gap: 10px;
    margin: 0;
    font-size: 15px;
    font-weight: 700;
    color: var(--theme-error);
  }

  .buttons {
    display: flex;
    gap: 12px;
    padding-top: 8px;
  }

  .danger {
    background: var(--theme-error);
  }
</style>
