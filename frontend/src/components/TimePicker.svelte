<script>
  // The time picker (Figma "Event editor / 3 pick time"). It takes the keyboard's place at the
  // bottom of the editor: a Day row with the week and arrows to move a week, an Hour row with AM
  // and PM, and a Minutes row with Done. For an all-day event only the Day row shows. Each tap
  // changes the time at once through onpick, and Done closes the picker.
  import { untrack } from 'svelte';
  import { fly } from 'svelte/transition';
  import Icon from './Icon.svelte';
  import { KEYBOARD_HEIGHT } from '../lib/keyboard.js';
  import { addDays, dayKey } from '../lib/dates.js';
  import { hourOf, MINUTES, pickerDayLabel, pickerDays, withDay, withHour, withMinute } from '../lib/editor.js';

  // value: the Date being picked. time: false for an all-day event, which picks only the day.
  let { value, time = true, onpick, ondone } = $props();

  // The week on the Day row. The arrows move it without changing the day picked.
  let week = $state(untrack(() => pickerDays(value)[0]));
  let days = $derived(pickerDays(week));
  let picked = $derived(dayKey(value));
  let clock = $derived(hourOf(value));

  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
</script>

<div
  class="picker"
  class:days-only={!time}
  role="group"
  aria-label="Pick a time"
  transition:fly={{ y: KEYBOARD_HEIGHT, opacity: 1, duration: still ? 0 : 250 }}
>
  <div class="row">
    <span class="label">Day</span>
    <button type="button" class="key arrow" aria-label="Week before" onclick={() => (week = addDays(week, -7))}>
      <Icon name="back" />
    </button>
    {#each days as day (dayKey(day))}
      <button
        type="button"
        class="key day"
        class:on={dayKey(day) === picked}
        aria-pressed={dayKey(day) === picked}
        onclick={() => onpick(withDay(value, day))}
      >
        {pickerDayLabel(day)}
      </button>
    {/each}
    <button type="button" class="key arrow" aria-label="Week after" onclick={() => (week = addDays(week, 7))}>
      <Icon name="forward" />
    </button>
    {#if !time}
      <button type="button" class="key done" onclick={ondone}>Done</button>
    {/if}
  </div>

  {#if time}
    <div class="row">
      <span class="label">Hour</span>
      {#each { length: 12 } as _, i (i)}
        <button
          type="button"
          class="key"
          class:on={clock.hour === i + 1}
          aria-pressed={clock.hour === i + 1}
          onclick={() => onpick(withHour(value, i + 1, clock.pm))}
        >
          {i + 1}
        </button>
      {/each}
      <span class="gap"></span>
      <button type="button" class="key half" class:on={!clock.pm} aria-pressed={!clock.pm} onclick={() => onpick(withHour(value, clock.hour, false))}>AM</button>
      <button type="button" class="key half" class:on={clock.pm} aria-pressed={clock.pm} onclick={() => onpick(withHour(value, clock.hour, true))}>PM</button>
    </div>

    <div class="row">
      <span class="label">Minutes</span>
      {#each MINUTES as minute (minute)}
        <button
          type="button"
          class="key minute"
          class:on={value.getMinutes() === minute}
          aria-pressed={value.getMinutes() === minute}
          onclick={() => onpick(withMinute(value, minute))}
        >
          :{String(minute).padStart(2, '0')}
        </button>
      {/each}
      <span class="gap"></span>
      <button type="button" class="key done" onclick={ondone}>Done</button>
    </div>
  {/if}
</div>

<style>
  .picker {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 20;
    height: 286px;
    display: flex;
    flex-direction: column;
    gap: 13px;
    padding: 20px 24px;
    border-radius: 24px 24px 0 0;
    background: var(--theme-raised);
    touch-action: manipulation;
    user-select: none;
  }

  .picker.days-only {
    height: auto;
  }

  .row {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 60px;
  }

  .label {
    flex: 0 0 96px;
    font-size: 15px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .key {
    flex: 1 1 0;
    min-width: 0;
    height: 60px;
    border-radius: 12px;
    background: var(--theme-surface);
    font-size: 18px;
    font-weight: 700;
    transition: scale 100ms;
  }

  .key:active {
    scale: 0.92;
  }

  .arrow {
    flex: 0 0 60px;
    display: grid;
    place-items: center;
  }

  .day {
    flex-grow: 2;
  }

  .half {
    flex: 0 0 72px;
  }

  .minute {
    flex-grow: 3;
  }

  .gap {
    flex: 0 0 16px;
  }

  .on {
    background: var(--theme-accent);
    color: var(--theme-on-accent);
    font-weight: 800;
  }

  .done {
    flex: 0 0 228px;
    background: var(--theme-accent);
    color: var(--theme-on-accent);
    font-weight: 800;
  }
</style>
