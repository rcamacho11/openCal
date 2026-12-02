<script>
  // The search panel under the header (Figma "Search"). It stays mounted and opens by growing,
  // which pushes the view below it down: with the keyboard up the view slides all the way out of
  // the bottom, and after Done the panel is 380 px with the view under it (lib/search.js,
  // panelSpace). CSS transitions move it, so a change halfway through carries on smoothly
  // instead of jumping. It asks the server a moment after the
  // last key, shows examples before anything is typed, results grouped into coming up and
  // earlier, a "Go to" row when the words name a day, or a plain line when nothing matches.
  // Touches here keep the focus in the field, so the keyboard stays up until Done.
  import Bubble from './Bubble.svelte';
  import Icon from './Icon.svelte';
  import { searchEvents } from '../lib/api.js';
  import { personOf } from '../lib/details.js';
  import { keyboardState } from '../lib/keyboardState.svelte.js';
  import { KEYBOARD_HEIGHT } from '../lib/keyboard.js';
  import { goToLabel, nothingLabel, panelSpace, resultGroups, SEARCH_WAIT_MS, TRY, whenLabel } from '../lib/search.js';

  // ontry(text): an example was tapped. onpick(event): a result was tapped.
  // ongoto(answer): the "Go to" row was tapped, with the server's {day, span}.
  // open: search is open. stage: the height in px of the space under the header.
  let { open, stage, query, now, people, hidden, ontry, onpick, ongoto } = $props();

  let space = $derived(panelSpace({ open, keyboardUp: keyboardState.up, stage, keyboard: KEYBOARD_HEIGHT }));

  let answer = $state(null);
  let answeredFor = $state('');
  let failed = $state(false);

  let typed = $derived(query.trim());
  let groups = $derived(resultGroups(answer, now, hidden));

  let request = 0;
  $effect(() => {
    const q = typed;
    const ask = ++request;
    if (!q) {
      answer = null;
      answeredFor = '';
      return;
    }
    const timer = setTimeout(() => {
      searchEvents(q)
        .then((result) => {
          if (ask !== request) return;
          answer = result;
          answeredFor = q;
          failed = false;
        })
        .catch(() => {
          if (ask === request) failed = true;
        });
    }, SEARCH_WAIT_MS);
    return () => clearTimeout(timer);
  });

  function hold(e) {
    e.preventDefault();
  }

</script>

<div class="drawer" style:height="{space.height}px" style:margin-bottom="{space.gap}px" inert={!open}>
  <div class="results" role="region" aria-label="Search results" onpointerdown={hold}>
    {#if !typed}
      <div class="message">
        <p class="lead">Type a name, place, person, day, date or time.</p>
        <div class="try">
          {#each TRY as example (example)}
            <button class="chip" onclick={() => ontry?.(example)}>{example}</button>
          {/each}
        </div>
      </div>
    {:else if failed}
      <div class="message">
        <p class="lead">Search isn’t working right now</p>
        <p class="hint">openCal couldn’t reach its own server. Try again in a moment.</p>
      </div>
    {:else if answer && answeredFor === typed}
      {#if answer.day}
        <button class="row go-to" onclick={() => ongoto?.(answer)}>
          <span class="day-icon"><Icon name="today" size={22} /></span>
          <span class="words">
            <span class="title">{goToLabel(answer, now)}</span>
            <span class="when">Go to this {answer.span}</span>
          </span>
        </button>
      {/if}
      {#each groups as [name, events] (name)}
        <div class="group">{name}</div>
        {#each events as event (event.id)}
          <button class="row" onclick={() => onpick?.(event)}>
            <Bubble person={personOf(event, people)} size={40} />
            <span class="words">
              <span class="title">{event.title}</span>
              <span class="when">{whenLabel(event, now)}</span>
            </span>
            {#if event.location}
              <span class="place"><Icon name="place" size={18} /><span>{event.location}</span></span>
            {/if}
            {#if event.video}
              <span class="video"><Icon name="video" size={18} />Video call</span>
            {/if}
          </button>
        {/each}
      {/each}
      {#if !answer.day && !groups.length}
        <div class="message">
          <p class="lead">{nothingLabel(typed)}</p>
          <p class="hint">Check the spelling, or try a person, a place or a day.</p>
        </div>
      {/if}
    {/if}
  </div>
</div>

<style>
  .drawer {
    flex: none;
    overflow: hidden;
    transition:
      height 250ms ease-out,
      margin-bottom 250ms ease-out;
  }

  .results {
    height: 100%;
    overflow-y: auto;
    overscroll-behavior: contain;
    display: flex;
    flex-direction: column;
    gap: 2px;
    padding: 12px;
    border-radius: 20px;
    background: var(--theme-surface);
  }

  @media (prefers-reduced-motion: reduce) {
    .drawer {
      transition: none;
    }
  }

  .message {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 12px;
  }

  .lead {
    margin: 0;
    font-size: 18px;
    font-weight: 800;
  }

  .hint {
    margin: 0;
    font-size: 16px;
    color: var(--theme-muted);
  }

  .try {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 8px;
  }

  .chip {
    height: 48px;
    padding: 0 18px;
    border-radius: 999px;
    background: var(--theme-raised);
    font-size: 16px;
    font-weight: 700;
  }

  .group {
    flex: none;
    display: flex;
    align-items: center;
    height: 32px;
    padding: 0 12px;
    font-size: 13px;
    font-weight: 800;
    color: var(--theme-muted);
  }

  .row {
    flex: none;
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 64px;
    padding: 0 12px;
    border-radius: 14px;
    text-align: left;
  }

  .row:active {
    background: var(--theme-raised);
  }

  .go-to {
    background: var(--theme-today);
  }

  .day-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--theme-accent);
    color: var(--theme-on-accent);
  }

  .words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .title {
    font-size: 17px;
    font-weight: 800;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .when {
    font-size: 14px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .place {
    flex: none;
    max-width: 320px;
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .place span {
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .video {
    flex: none;
    display: flex;
    align-items: center;
    gap: 8px;
    height: 32px;
    padding: 0 12px;
    border-radius: 999px;
    background: var(--theme-raised);
    font-size: 13px;
    font-weight: 800;
  }
</style>
