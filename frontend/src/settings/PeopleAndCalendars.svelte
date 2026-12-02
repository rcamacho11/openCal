<script>
  // People and calendars (Figma "Settings / 1 people and calendars"): people on the left, the
  // chosen person's calendars on the right. A tap on a calendar opens its sheet, the switch turns
  // it on or off. Calendars with no person get an "Unassigned" row so they can't get lost.
  // Share links are never shown: the API doesn't send them (docs/security.md).
  import Bubble from '../components/Bubble.svelte';
  import Icon from '../components/Icon.svelte';
  import Toggle from '../components/Toggle.svelte';
  import CalendarSheet from './CalendarSheet.svelte';
  import PersonSheet from './PersonSheet.svelte';
  import { addPerson, updateSource } from '../lib/api.js';
  import {
    calendarCount,
    calendarsOf,
    nextColor,
    personSummary,
    rowStatus,
    sourceChip,
    unassigned
  } from '../lib/settings.js';
  import { shortTime } from '../lib/clock.js';

  // selected: the chosen person's id, or null for Unassigned. onchanged() fetches people and
  // sources again. onaddcalendar(personId) opens the add a share link screen.
  let {
    people,
    sources,
    accounts = [],
    now,
    selected = $bindable(),
    onchanged,
    onaddcalendar,
    onreplacelink,
    onreconnect
  } = $props();

  let editing = $state(false);
  let openId = $state(null);
  let problem = $state('');

  let loose = $derived(unassigned(sources, people));
  let person = $derived(people.find((p) => p.id === selected) ?? null);
  let calendars = $derived(person ? calendarsOf(person.id, sources) : loose);
  let open = $derived(sources.find((s) => s.id === openId) ?? null);
  let waiting = $derived(accounts.filter((a) => a.status === 'reconnect_needed'));

  // Keep a real choice: the first person, or Unassigned when there is no one.
  $effect(() => {
    if (selected === null && loose.length) return;
    if (!people.some((p) => p.id === selected)) selected = people[0]?.id ?? null;
  });

  async function act(task) {
    problem = '';
    try {
      await task();
    } catch (error) {
      problem = error.message;
    }
    await onchanged();
  }

  const turn = (source, enabled) => act(() => updateSource(source.id, { enabled }));

  function addSomeone() {
    act(async () => {
      const added = await addPerson({ name: 'New person', color: nextColor(people) });
      selected = added.id;
      editing = true;
    });
  }

  // "Its 4 calendars keep showing their events from Nov 30, 6:05 PM."
  function waitingWords(account) {
    const theirs = sources.filter((s) => s.account_id === account.id);
    if (!theirs.length) return 'Proton stopped accepting the sign-in.';
    const count = theirs.length === 1 ? 'calendar keeps' : `${theirs.length} calendars keep`;
    const last = theirs.map((s) => s.last_synced_at).filter(Boolean).sort()[0];
    const since = last
      ? `from ${new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(new Date(last))}, ${shortTime(new Date(last))}`
      : 'it already has';
    const whose = theirs.length === 1 ? 'its' : 'their';
    return `Proton stopped accepting the sign-in. Its ${count} showing ${whose} events ${since}.`;
  }

  function rowKey(e, source) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      openId = source.id;
    }
  }
</script>

<div class="people-and-calendars">
  {#each waiting as account (account.id)}
    <div class="banner" role="alert">
      <span class="problem-icon"><Icon name="problem" size={26} /></span>
      <div class="banner-words">
        <div class="banner-title">Reconnect needed for {account.label}</div>
        <div class="setting-hint">{waitingWords(account)}</div>
      </div>
      <button class="pill-button primary reconnect" onclick={() => onreconnect(account)}>Reconnect</button>
    </div>
  {/each}

  <div class="body">
    <section class="panel left" aria-label="People">
      <h2 class="panel-title">People</h2>
      <div class="list">
        {#each people as p (p.id)}
          <button class="person-row" class:chosen={p.id === selected} aria-pressed={p.id === selected} onclick={() => (selected = p.id)}>
            <Bubble person={p} size={44} />
            <span class="person-words">
              <span class="person-name">{p.name}</span>
              <span class="setting-hint">{calendarCount(calendarsOf(p.id, sources).length)}</span>
            </span>
            <span class="chevron"><Icon name="forward" size={22} /></span>
          </button>
        {/each}
        {#if loose.length}
          <button class="person-row" class:chosen={selected === null} aria-pressed={selected === null} onclick={() => (selected = null)}>
            <Bubble size={44} />
            <span class="person-words">
              <span class="person-name">Unassigned</span>
              <span class="setting-hint">{calendarCount(loose.length)}</span>
            </span>
            <span class="chevron"><Icon name="forward" size={22} /></span>
          </button>
        {/if}
      </div>
      <button class="pill-button" onclick={addSomeone}><Icon name="add person" size={22} />Add person</button>
    </section>

    <section class="panel right" aria-label="Calendars">
      <div class="head">
        <Bubble {person} size={56} />
        <div class="head-words">
          <div class="head-name">{person ? person.name : 'Unassigned'}</div>
          <div class="setting-hint">
            {person ? personSummary(person, people) : 'Calendars with no person. Tap one to give it to someone.'}
          </div>
        </div>
        {#if person}
          <button class="pill-button" onclick={() => (editing = true)}><Icon name="edit" size={22} />Edit person</button>
        {/if}
      </div>

      <div class="calendars">
        {#each calendars as source (source.id)}
          {@const status = rowStatus(source, now)}
          <div class="divider"></div>
          <div
            class="calendar-row"
            role="button"
            tabindex="0"
            aria-label="{source.name}, {sourceChip(source)}"
            onclick={() => (openId = source.id)}
            onkeydown={(e) => rowKey(e, source)}
          >
            <div class="calendar-words" class:off={!source.enabled}>
              <div class="calendar-top">
                <span class="calendar-name">{source.name}</span>
                <span class="tag">{sourceChip(source)}</span>
              </div>
              <div class="calendar-status" class:error={status.tone === 'error'}>
                <span class="dot" style:background="var(--theme-{status.tone})"></span>
                <span>{status.words}</span>
              </div>
            </div>
            {#if source.writable && source.enabled}
              <span class="can-edit"><Icon name="edit" size={18} />Can edit</span>
            {/if}
            <Toggle on={source.enabled} label="Show {source.name} on the wall" onchange={(on) => turn(source, on)} />
            <span class="chevron"><Icon name="forward" size={22} /></span>
          </div>
        {:else}
          <div class="divider"></div>
          <p class="empty setting-hint">No calendars yet. Add one to show its events on the wall.</p>
        {/each}
        <div class="divider"></div>
      </div>

      {#if problem}<p class="problem-text" role="alert">{problem}</p>{/if}
      <button class="pill-button primary add" onclick={() => onaddcalendar(person?.id ?? null)}>
        <Icon name="add" size={22} />Add calendar
      </button>
    </section>
  </div>
</div>

{#if editing && person}
  <PersonSheet {person} {people} {sources} {onchanged} onclose={() => (editing = false)} onremoved={() => (selected = undefined)} />
{/if}

{#if open}
  <CalendarSheet
    source={open}
    {people}
    {now}
    {onchanged}
    onclose={() => (openId = null)}
    onreplacelink={() => {
      const source = open;
      openId = null;
      onreplacelink(source);
    }}
  />
{/if}

<style>
  .people-and-calendars {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 20px;
  }

  .banner {
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 72px;
    padding: 10px 24px;
    border-radius: 20px;
    background: var(--theme-surface);
  }

  .problem-icon {
    color: var(--theme-error);
  }

  .banner .reconnect {
    margin-left: auto;
  }

  .banner-title {
    font-size: 18px;
    font-weight: 800;
  }

  .body {
    flex: 1;
    min-height: 0;
    display: flex;
    gap: 20px;
  }

  .panel {
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding: 20px;
    border-radius: 20px;
    background: var(--theme-surface);
  }

  .left {
    flex: none;
    width: 400px;
    gap: 6px;
  }

  .right {
    flex: 1;
    min-width: 0;
    padding: 20px 28px;
  }

  .panel-title {
    margin: 0 0 12px;
    font-size: 20px;
    font-weight: 800;
  }

  .list {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding-bottom: 12px;
  }

  .left .pill-button {
    align-self: flex-start;
  }

  .person-row {
    flex: none;
    display: flex;
    align-items: center;
    gap: 14px;
    height: 72px;
    padding: 0 14px;
    border-radius: 14px;
    text-align: left;
  }

  .person-row.chosen {
    background: var(--theme-raised);
  }

  .person-words,
  .head-words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }

  .person-name {
    font-size: 18px;
    font-weight: 800;
  }

  .chevron {
    flex: none;
    color: var(--theme-muted);
  }

  .head {
    display: flex;
    align-items: center;
    gap: 16px;
    padding-bottom: 16px;
  }

  .head-name {
    font-size: 26px;
    font-weight: 800;
  }

  .calendars {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    display: flex;
    flex-direction: column;
  }

  .calendar-row {
    flex: none;
    display: flex;
    align-items: center;
    gap: 20px;
    min-height: 84px;
    cursor: pointer;
  }

  .calendar-words {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .calendar-words.off {
    opacity: 0.7;
    color: var(--theme-muted);
  }

  .calendar-top {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .calendar-name {
    font-size: 18px;
    font-weight: 800;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .calendar-status {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .calendar-status.error {
    color: var(--theme-text);
  }

  .dot {
    flex: none;
    width: 10px;
    height: 10px;
    border-radius: 50%;
  }

  .can-edit {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 14px;
    font-weight: 700;
    color: var(--theme-muted);
  }

  .empty {
    margin: 0;
    padding: 30px 0;
  }

  .problem-text {
    margin: 12px 0 0;
  }

  .add {
    align-self: flex-start;
    margin-top: 16px;
  }
</style>
