<script>
  // openCal's on-screen keyboard (Figma "Event editor / 8 keyboard"). Mounted once by the shell,
  // it opens whenever a text field has focus and closes when focus leaves. Keys never take the
  // focus, so the field keeps its caret. Each key writes into the field and sends an `input`
  // event, so `bind:value` sees it like normal typing. Next moves to the next field in the form,
  // Done closes the keyboard. While it is up, --keyboard-height and --keyboard-space tell the
  // screen how much room it takes, and keyboardState.up says it is up. It slides up and down in
  // 250 ms. Nothing typed is kept or logged here.
  import { onMount } from 'svelte';
  import { fly } from 'svelte/transition';
  import { keyboardState } from '../lib/keyboardState.svelte.js';
  import {
    KEYBOARD_HEIGHT,
    isEmailField,
    isTypingField,
    keyLabel,
    lastAction,
    keyRows,
    nextField,
    press,
    startLayer,
    startShift
  } from '../lib/keyboard.js';

  let target = $state(null);
  let layer = $state('letters');
  let shift = $state(false);
  let action = $state('Done');
  let email = $state(false);

  let rows = $derived(keyRows(layer, action, { email }));

  function fieldsNear(el) {
    const scope = el.form ?? el.closest('[data-keyboard-group]') ?? document;
    return Array.from(scope.querySelectorAll('input, textarea')).filter(
      (f) => isTypingField(f) && f.getClientRects().length > 0
    );
  }

  function open(el) {
    target = el;
    layer = startLayer(el);
    shift = startShift(el, el.value);
    action = nextField(fieldsNear(el), el) ? 'Next' : lastAction(el);
    email = isEmailField(el);
  }

  function close() {
    target = null;
  }

  // Inputs of type url or email have no caret position to read, so they type at the end.
  function selection(el) {
    try {
      if (el.selectionStart != null) return [el.selectionStart, el.selectionEnd];
    } catch {
      // Not supported for this input type.
    }
    return [el.value.length, el.value.length];
  }

  function write(el, value, at) {
    el.value = value;
    try {
      el.setSelectionRange(at, at);
    } catch {
      // Not supported for this input type.
    }
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function tap(key) {
    const el = target;
    if (!el || !el.isConnected) return close();
    if (key.kind === 'action') {
      const next = action === 'Next' ? nextField(fieldsNear(el), el) : null;
      if (next) return next.focus();
      // A word like Connect submits the field's form, as Enter would.
      if (action !== 'Done' && action !== 'Next') el.form?.requestSubmit();
      el.blur();
      return;
    }
    const [start, end] = selection(el);
    const max = el.maxLength > 0 ? el.maxLength : Infinity;
    const after = press({ value: el.value, start, end, layer, shift }, key);
    layer = after.layer;
    shift = after.shift;
    if (after.value !== el.value && after.value.length <= Math.max(max, el.value.length)) {
      write(el, after.value, after.start);
    }
  }

  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Keys keep the focus where it is, so the caret stays in the field.
  function hold(e) {
    e.preventDefault();
  }

  $effect(() => {
    const root = document.documentElement.style;
    keyboardState.up = !!target;
    if (target) {
      root.setProperty('--keyboard-height', `${KEYBOARD_HEIGHT}px`);
      root.setProperty('--keyboard-space', `${KEYBOARD_HEIGHT + 16}px`);
      const el = target;
      requestAnimationFrame(() => el.scrollIntoView?.({ block: 'nearest' }));
    } else {
      root.removeProperty('--keyboard-height');
      root.removeProperty('--keyboard-space');
    }
  });

  onMount(() => {
    function focusin(e) {
      if (isTypingField(e.target)) open(e.target);
    }
    // Wait a moment: focus moving to the next field fires focusout first.
    function focusout() {
      setTimeout(() => {
        if (!isTypingField(document.activeElement)) close();
      });
    }
    // A sheet or screen that closes takes its field with it, without a focusout.
    const watcher = new MutationObserver(() => {
      if (target && !target.isConnected) close();
    });
    watcher.observe(document.body, { childList: true, subtree: true });
    document.addEventListener('focusin', focusin);
    document.addEventListener('focusout', focusout);
    if (isTypingField(document.activeElement)) open(document.activeElement);
    return () => {
      watcher.disconnect();
      document.removeEventListener('focusin', focusin);
      document.removeEventListener('focusout', focusout);
      close();
    };
  });
</script>

{#if target}
  <div
    class="keyboard"
    role="group"
    aria-label="Keyboard"
    onpointerdown={hold}
    transition:fly|global={{ y: KEYBOARD_HEIGHT, opacity: 1, duration: still ? 0 : 250 }}
  >
    {#each rows as row, i (i)}
      <div class="row">
        {#each row as key (key.label)}
          <button
            type="button"
            tabindex="-1"
            class="key {key.kind}"
            class:wide={key.wide}
            class:on={key.kind === 'shift' && shift}
            aria-label={key.kind === 'space' ? 'Space' : keyLabel(key, shift)}
            onpointerdown={hold}
            onclick={() => tap(key)}
          >
            {#if key.kind !== 'space'}{keyLabel(key, shift)}{/if}
          </button>
        {/each}
      </div>
    {/each}
  </div>
{/if}

<style>
  .keyboard {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 20;
    height: 286px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 20px 24px;
    border-radius: 24px 24px 0 0;
    background: var(--theme-raised);
    touch-action: manipulation;
    user-select: none;
  }

  .row {
    flex: 1;
    display: flex;
    justify-content: center;
    gap: 8px;
  }

  .key {
    flex: 0 0 calc((100% - 72px) / 10);
    min-height: 48px;
    border-radius: 12px;
    background: var(--theme-surface);
    font-size: 22px;
    font-weight: 700;
    transition: transform 100ms;
  }

  .key:active {
    transform: scale(0.92);
  }

  .wide {
    flex-basis: calc(15% - 6.8px);
    font-size: 16px;
    font-weight: 800;
  }

  .shift,
  .delete,
  .layer,
  .space {
    background: var(--theme-line);
  }

  .space {
    flex: 1 1 auto;
  }

  .shift.on {
    background: var(--theme-surface);
    color: var(--theme-accent);
  }

  .action {
    background: var(--theme-accent);
    color: var(--theme-on-accent);
  }
</style>
