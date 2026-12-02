<script>
  // Sign in to a calendar account (Figma "Sign in / 1 choose service" to "8 pick calendars").
  // Only Proton works in V1. The password lives only in its field until Sign in, is sent once
  // and the field is cleared at once, so it is never kept in the page, browser storage or the
  // URL (docs/security.md). Proton may then ask for a 2FA code or a human check. Proton's check
  // page won't load inside openCal, so it is solved on a phone through a QR code, or off the
  // kiosk in Proton's own window (lib/humanCheck.js). Last, the account's calendars are picked
  // and given to people.
  import { onMount, tick } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Toggle from '../components/Toggle.svelte';
  import Flow from './Flow.svelte';
  import PersonPicker from './PersonPicker.svelte';
  import Steps from './Steps.svelte';
  import {
    addProtonCalendar,
    getAccountCalendars,
    protonConnect,
    protonTwoFactor,
    protonVerified,
    updateSource
  } from '../lib/api.js';
  import { checkWays, isKiosk, openCheckWindow, qrCode } from '../lib/humanCheck.js';
  import { keyboardState } from '../lib/keyboardState.svelte.js';
  import {
    addLabel,
    CODE_LENGTH,
    codeReady,
    deleteDigit,
    plainError,
    SERVICES,
    startPicks,
    typeDigit
  } from '../lib/signin.js';

  // username: set when reconnecting an account, which skips the service list.
  // ondone(added) runs once the calendars are added (or none were left to add).
  let { people, personId = null, sources = [], username: knownName = '', onback, onclose, ondone } = $props();

  // 'service', 'password', 'signing', 'verify', 'code' or 'pick'.
  let screen = $state('service');
  let username = $state('');
  let password = $state('');
  let showPassword = $state(false);
  let problem = $state('');
  let busy = $state(false);
  let attempt = null;
  let verifyUrl = $state('');
  let code = $state('');
  let accountId = null;
  let picks = $state([]);
  let writable = $state(false);
  // Which steps of "Signing in" are done: 0 while the password is checked, 2 while calendars load.
  let progress = $state(0);

  let signedInAs = $state('');
  let chosen = $derived(picks.filter((p) => p.on));
  let verifyHost = $derived.by(() => {
    try {
      return new URL(verifyUrl).host;
    } catch {
      return 'verify.proton.me';
    }
  });
  let ways = checkWays({ kiosk: isKiosk(typeof location === 'undefined' ? '' : location.search) });
  let qr = $derived(verifyUrl ? qrCode(verifyUrl) : null);
  let signingSteps = $derived(
    [
      ['password', 'Password checked', 'Checking your password'],
      ['unlock', 'Calendars unlocked', 'Unlocking your calendars'],
      ['find', 'Calendars found', 'Finding your calendars']
    ].map(([key, done, doing], i) => ({
      key,
      state: i < progress ? 'done' : i === progress ? 'active' : 'waiting',
      words: i < progress ? done : doing
    }))
  );

  async function focus(id) {
    await tick();
    document.getElementById(id)?.focus();
  }

  function choose(service) {
    if (!service.ready) return;
    problem = '';
    screen = 'password';
    focus(username ? 'proton-password' : 'proton-username');
  }

  async function signIn(e) {
    e.preventDefault();
    if (busy || !username.trim() || !password) return;
    const secret = password;
    password = '';
    showPassword = false;
    problem = '';
    busy = true;
    progress = 0;
    screen = 'signing';
    try {
      await handle(await protonConnect(username.trim(), secret));
    } catch (error) {
      screen = 'password';
      problem = error.status === 401 ? 'That password didn’t work. Check it and try again.' : plainError(error);
      focus('proton-password');
    } finally {
      busy = false;
    }
  }

  // What Proton answered: signed in, or it wants a 2FA code or a human check first.
  async function handle(result) {
    if (result.state === 'connected') {
      accountId = result.account_id;
      signedInAs = username.trim();
      return loadCalendars();
    }
    attempt = result.attempt_id;
    if (result.state === '2fa_required') {
      code = '';
      screen = 'code';
    } else {
      verifyUrl = result.verify_url ?? '';
      screen = 'verify';
    }
  }

  async function loadCalendars() {
    screen = 'signing';
    progress = 2;
    try {
      const calendars = await getAccountCalendars(accountId);
      picks = startPicks(calendars, people, personId, sources, accountId);
      if (picks.length === 0) return ondone([]);
      progress = 3;
      screen = 'pick';
    } catch (error) {
      screen = 'password';
      problem = plainError(error);
    }
  }

  // The 2FA code, from the pad or a real keyboard.
  async function sendCode() {
    if (busy || !codeReady(code)) return;
    busy = true;
    problem = '';
    try {
      await handle(await protonTwoFactor(attempt, code));
    } catch (error) {
      problem = plainError(error);
      code = '';
      if (error.status !== 401) screen = 'password';
    } finally {
      busy = false;
    }
  }

  function codeKey(e) {
    if (screen !== 'code') return;
    if (/^\d$/.test(e.key)) code = typeDigit(code, e.key);
    else if (e.key === 'Backspace') code = deleteDigit(code);
    else if (e.key === 'Enter') sendCode();
    else return;
    e.preventDefault();
  }

  async function verified() {
    if (busy) return;
    busy = true;
    problem = '';
    try {
      await handle(await protonVerified(attempt));
    } catch (error) {
      screen = 'password';
      problem = plainError(error);
    } finally {
      busy = false;
    }
  }

  async function addCalendars() {
    if (busy || !chosen.length) return;
    busy = true;
    problem = '';
    const added = [];
    try {
      for (const pick of chosen) {
        const source = await addProtonCalendar({
          account_id: accountId,
          calendar_id: pick.id,
          person_id: pick.person,
          name: pick.name
        });
        added.push(source);
        picks = picks.map((p) => (p.id === pick.id ? { ...p, on: false, added: true } : p));
        if (writable && source.can_write) await updateSource(source.id, { writable: true });
      }
      ondone(added);
    } catch (error) {
      // The ones already added stay added. Tapping Add again sends the rest.
      problem = plainError(error);
    } finally {
      busy = false;
    }
  }

  function setPick(id, change) {
    picks = picks.map((p) => (p.id === id ? { ...p, ...change } : p));
  }

  onMount(() => {
    if (knownName) {
      username = knownName;
      screen = 'password';
      focus('proton-password');
    }
    return () => {
      password = '';
    };
  });
</script>

<svelte:window onkeydown={codeKey} />

{#if screen === 'service'}
  <Flow
    where="Add a calendar"
    {onback}
    {onclose}
    title="Which calendar do you use?"
    lead="Sign in once and openCal keeps your events up to date. You can add more accounts later in Settings."
  >
    {#snippet hint()}<Icon name="private" size={20} />openCal never keeps your account password.{/snippet}
    {#each SERVICES as service (service.key)}
      <button class="service" disabled={!service.ready} onclick={() => choose(service)}>
        <span class="service-words">
          <span class="service-name">{service.name}</span>
          <span class="setting-hint">{service.ready ? service.note : `${service.note} Coming later.`}</span>
        </span>
        <span class="chevron"><Icon name="forward" size={22} /></span>
      </button>
    {/each}
  </Flow>
{:else if screen === 'password'}
  <Flow
    where="Add a calendar"
    tag="Proton"
    onback={knownName ? onback : () => ((screen = 'service'), (problem = ''))}
    {onclose}
    title="Sign in to Proton"
    lead="Use the Proton account that has your calendars. openCal uses your password once to sign in, then forgets it."
  >
    {#snippet hint()}<Icon name="private" size={20} />Your password is never saved.{/snippet}
    <form class="signin-form" onsubmit={signIn}>
      <div class="field">
        <label class="field-label" for="proton-username">Email or username</label>
        <input
          id="proton-username"
          class="field-input"
          inputmode="email"
          maxlength="200"
          autocomplete="off"
          autocapitalize="off"
          spellcheck="false"
          bind:value={username}
        />
      </div>
      <div class="field">
        <label class="field-label" for="proton-password">Password</label>
        <div class="secret">
          <input
            id="proton-password"
            class="field-input"
            class:wrong={!!problem}
            type={showPassword ? 'text' : 'password'}
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            data-keyboard-action="Sign in"
            bind:value={password}
          />
          <button type="button" class="show" onpointerdown={(e) => e.preventDefault()} onclick={() => (showPassword = !showPassword)}>
            {showPassword ? 'Hide' : 'Show'}
          </button>
        </div>
        {#if problem}<p class="problem-text wrong-line" role="alert"><Icon name="problem" size={18} />{problem}</p>{/if}
      </div>
      {#if !keyboardState.up}
        <button class="pill-button primary sign-in" type="submit" disabled={busy || !username.trim() || !password}>Sign in</button>
      {/if}
    </form>
  </Flow>
{:else if screen === 'signing'}
  <Flow
    where="Add a calendar"
    tag="Proton"
    title="Signing in"
    lead="openCal is opening your Proton calendars. Proton keeps them encrypted, so this takes a few seconds."
  >
    {#snippet hint()}<Icon name="private" size={20} />openCal forgets your password when this finishes.{/snippet}
    <Steps steps={signingSteps} />
  </Flow>
{:else if screen === 'verify'}
  <Flow
    where="Add a calendar"
    tag="Proton"
    onback={() => ((screen = 'password'), (problem = ''))}
    {onclose}
    title="Solve the check on your phone"
    lead="Scan the code with your phone and solve the short puzzle on Proton’s page. When it says you’re done, tap Done here."
  >
    {#snippet hint()}
      <div class="check-side">
        {#if problem}<p class="problem-text" role="alert">{problem}</p>{/if}
        <span class="wait"><Icon name="time" size={20} />This sign-in waits 5 minutes.</span>
      </div>
    {/snippet}
    {#snippet actions()}
      <button class="pill-button primary" disabled={busy} onclick={verified}><Icon name="done" size={22} />Done</button>
      {#if ways.includes('window')}
        <button class="pill-button" onclick={() => openCheckWindow(verifyUrl)}>Solve it here</button>
      {/if}
    {/snippet}
    <div class="scan">
      {#if qr}
        <svg class="qr" viewBox="-2 -2 {qr.size + 4} {qr.size + 4}" role="img" aria-label="QR code for Proton’s check" shape-rendering="crispEdges">
          <rect x="-2" y="-2" width={qr.size + 4} height={qr.size + 4} fill="#fff" />
          <path d={qr.path} fill="#16181d" />
        </svg>
      {/if}
      <span class="scan-title">Scan with your phone camera</span>
      <span class="setting-hint">Opens {verifyHost}</span>
    </div>
  </Flow>
{:else if screen === 'code'}
  <Flow
    where="Add a calendar"
    tag="Proton"
    onback={() => ((screen = 'password'), (problem = ''))}
    {onclose}
    title="Enter your 2FA code"
    lead="Open your authenticator app and type the 6 digit code it shows for Proton."
  >
    {#snippet hint()}
      <div class="code-side">
        <div class="code" aria-label="2FA code, {code.length} of {CODE_LENGTH} digits">
          {#each Array(CODE_LENGTH) as _, i (i)}
            <span class="digit" class:current={i === code.length}>{code[i] ?? ''}</span>
          {/each}
        </div>
        {#if problem}<p class="problem-text" role="alert">{problem}</p>{/if}
        <span class="wait"><Icon name="time" size={20} />This sign-in waits 5 minutes for the code.</span>
      </div>
    {/snippet}
    {#snippet actions()}
      <button class="pill-button primary" disabled={busy || !codeReady(code)} onclick={sendCode}>Continue</button>
    {/snippet}
    <div class="pad">
      {#each ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as d (d)}
        <button class="pad-key" onclick={() => (code = typeDigit(code, d))}>{d}</button>
      {/each}
      <span></span>
      <button class="pad-key" onclick={() => (code = typeDigit(code, '0'))}>0</button>
      <button class="pad-key delete" onclick={() => (code = deleteDigit(code))}>Delete</button>
    </div>
  </Flow>
{:else}
  <Flow
    where="Add a calendar"
    tag="Proton"
    {onclose}
    title="Choose calendars to show"
    lead="Tap a person to say whose calendar it is. Their color goes on every event from it."
  >
    {#snippet hint()}<span class="signed-in"><Icon name="done" size={20} /></span>Signed in as {signedInAs}{/snippet}
    {#snippet actions()}
      <div class="add-side">
        {#if problem}<p class="problem-text" role="alert">{problem}</p>{/if}
        <button class="pill-button primary" disabled={busy || !chosen.length} onclick={addCalendars}>
          {busy ? 'Adding…' : addLabel(chosen.length)}
        </button>
      </div>
    {/snippet}
    {#each picks.filter((p) => !p.added) as pick (pick.id)}
      <div class="pick" class:off={!pick.on}>
        <button
          class="check-mark"
          class:on={pick.on}
          role="checkbox"
          aria-checked={pick.on}
          aria-label="Show {pick.name}"
          onclick={() => setPick(pick.id, { on: !pick.on })}
        >
          {#if pick.on}<Icon name="done" size={18} />{/if}
        </button>
        <span class="pick-name">{pick.name}</span>
        {#if people.length}
          <span class="pick-people">
            <PersonPicker {people} value={pick.person} onchange={(id) => setPick(pick.id, { person: id, on: true })} />
          </span>
        {/if}
      </div>
    {/each}
    <div class="pick write">
      <div class="setting-words">
        <div class="setting-label small">Add and change events from the wall</div>
        <div class="setting-hint">Off means this screen only shows these calendars.</div>
      </div>
      <Toggle on={writable} label="Add and change events from the wall" onchange={(on) => (writable = on)} />
    </div>
  </Flow>
{/if}

<style>
  .service {
    flex: none;
    display: flex;
    align-items: center;
    gap: 18px;
    min-height: 88px;
    padding: 0 24px;
    border-radius: 20px;
    background: var(--theme-surface);
    text-align: left;
    transition: scale 100ms;
  }

  .service:active:not(:disabled) {
    scale: 0.98;
  }

  .service:disabled {
    opacity: 0.4;
    cursor: default;
  }

  .service-words {
    flex: 1;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  .service-name {
    font-size: 22px;
    font-weight: 800;
  }

  .chevron {
    flex: none;
    color: var(--theme-muted);
  }

  .signin-form {
    display: flex;
    flex-direction: column;
    gap: 18px;
  }

  .secret {
    position: relative;
  }

  .secret .field-input {
    padding-right: 96px;
  }

  .field-input.wrong,
  .field-input.wrong:focus {
    box-shadow: inset 0 0 0 2px var(--theme-error);
  }

  .show {
    position: absolute;
    right: 8px;
    top: 50%;
    translate: 0 -50%;
    height: 44px;
    padding: 0 16px;
    border-radius: 999px;
    background: var(--theme-raised);
    font-size: 14px;
    font-weight: 800;
  }

  .wrong-line {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
  }

  .sign-in {
    align-self: flex-start;
  }

  /* The QR code is always dark on white, in both themes, so any phone can scan it. */
  .scan {
    align-self: center;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 32px;
    border-radius: 24px;
    background: var(--theme-surface);
  }

  .qr {
    width: 248px;
    height: 248px;
    border-radius: 8px;
  }

  .scan-title {
    margin-top: 6px;
    font-size: 17px;
    font-weight: 800;
  }

  .check-side {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .code-side {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .code {
    display: flex;
    gap: 10px;
  }

  .digit {
    display: grid;
    place-items: center;
    width: 60px;
    height: 76px;
    border-radius: 12px;
    background: var(--theme-raised);
    color: var(--theme-text);
    font-size: 32px;
    font-weight: 800;
  }

  .digit.current {
    background: var(--theme-surface);
    box-shadow: inset 0 0 0 2px var(--theme-accent);
  }

  .wait {
    display: flex;
    align-items: center;
    gap: 10px;
  }

  .problem-text {
    margin: 0;
  }

  .pad {
    align-self: center;
    display: grid;
    grid-template-columns: repeat(3, 124px);
    gap: 10px;
  }

  .pad-key {
    height: 76px;
    border-radius: 16px;
    background: var(--theme-surface);
    font-size: 28px;
    font-weight: 800;
    transition: scale 100ms;
  }

  .pad-key:active {
    scale: 0.94;
  }

  .pad-key.delete {
    background: var(--theme-raised);
    font-size: 17px;
  }

  .signed-in {
    display: grid;
    color: var(--theme-success);
  }

  .add-side {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }

  .pick {
    flex: none;
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 76px;
    padding: 0 16px;
    border-radius: 16px;
    background: var(--theme-surface);
  }

  .pick.write {
    padding: 8px 18px;
  }

  .check-mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 48px;
    height: 48px;
    border-radius: 50%;
    color: var(--theme-on-accent);
  }

  .check-mark::before {
    content: '';
    grid-area: 1 / 1;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    box-shadow: inset 0 0 0 2px var(--theme-muted);
  }

  .check-mark.on::before {
    background: var(--theme-accent);
    box-shadow: none;
  }

  .check-mark :global(svg) {
    grid-area: 1 / 1;
    z-index: 1;
  }

  .pick-name {
    flex: 1;
    min-width: 0;
    font-size: 19px;
    font-weight: 800;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }

  .pick.off .pick-name {
    color: var(--theme-muted);
  }

  .pick.off .pick-people {
    opacity: 0.5;
  }

  .setting-label.small {
    font-size: 17px;
  }
</style>
