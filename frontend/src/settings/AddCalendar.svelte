<script>
  // Add a calendar (Figma "Settings / add calendar"): the three ways in, for the person whose
  // Add calendar was tapped. Sign in, paste a share link, or import a file from a USB stick.
  import Icon from '../components/Icon.svelte';
  import Flow from './Flow.svelte';

  let { person = null, onsignin, onsharelink, onimport, onback, onclose } = $props();

  let whose = $derived(person ? `Its events show in ${person.name}’s color.` : 'Give it to a person afterwards to color its events.');

  let choices = $derived([
    { icon: 'private', title: 'Sign in to an account', note: 'Proton, Google, Outlook or iCloud. See and edit your events.', first: true, go: onsignin },
    { icon: 'share link', title: 'Paste a share link', note: 'Show a calendar from Proton, Google or another app. Read only.', go: onsharelink },
    { icon: 'list', title: 'Import from a USB stick', note: 'Copy events from a calendar file on a USB stick.', go: onimport }
  ]);
</script>

<Flow
  where="Settings"
  {onback}
  {onclose}
  title={person ? `Add a calendar for ${person.name}` : 'Add a calendar'}
  lead="Sign in to another account, add a share link, or bring in a file from a USB stick. {whose}"
>
  {#each choices as choice (choice.title)}
    <button class="choice" onclick={() => choice.go()}>
      <span class="choice-icon" class:first={choice.first}><Icon name={choice.icon} size={24} /></span>
      <span class="words">
        <span class="title">{choice.title}</span>
        <span class="setting-hint">{choice.note}</span>
      </span>
      <span class="chevron"><Icon name="forward" size={22} /></span>
    </button>
  {/each}
</Flow>

<style>
  .choice {
    flex: none;
    display: flex;
    align-items: center;
    gap: 18px;
    min-height: 92px;
    padding: 0 20px;
    border-radius: 20px;
    background: var(--theme-surface);
    text-align: left;
    transition: scale 100ms;
  }

  .choice:active {
    scale: 0.98;
  }

  .choice-icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 56px;
    height: 56px;
    border-radius: 50%;
    background: var(--theme-raised);
  }

  .choice-icon.first {
    background: var(--theme-accent);
    color: var(--theme-on-accent);
  }

  .words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .title {
    font-size: 20px;
    font-weight: 800;
  }

  .chevron {
    flex: none;
    color: var(--theme-muted);
  }
</style>
