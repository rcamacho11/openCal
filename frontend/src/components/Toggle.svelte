<script>
  // The on and off switch from design/figma/settings.js: 60 by 36, the knob on the right when on.
  let { on, label, onchange, disabled = false } = $props();
</script>

<button
  class="toggle"
  class:on
  role="switch"
  aria-checked={on}
  aria-label={label}
  {disabled}
  onclick={(e) => {
    e.stopPropagation();
    onchange(!on);
  }}
>
  <span class="knob"></span>
</button>

<style>
  /* The switch is 36 px tall, so the button around it pads it out to a 48 px target. */
  .toggle {
    flex: none;
    display: grid;
    align-items: center;
    width: 60px;
    height: 48px;
    background: none;
  }

  .toggle::before {
    content: '';
    grid-area: 1 / 1;
    height: 36px;
    border-radius: 18px;
    background: var(--theme-line);
    transition: background-color 150ms;
  }

  .toggle.on::before {
    background: var(--theme-accent);
  }

  .knob {
    grid-area: 1 / 1;
    width: 28px;
    height: 28px;
    margin-left: 4px;
    border-radius: 50%;
    background: var(--theme-surface);
    transition: margin-left 150ms;
  }

  .toggle.on .knob {
    margin-left: 28px;
  }

  .toggle:disabled {
    opacity: 0.4;
    cursor: default;
  }

  @media (prefers-reduced-motion: reduce) {
    .toggle::before,
    .knob {
      transition: none;
    }
  }
</style>
