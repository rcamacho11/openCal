<script>
  // Sign in to a calendar account (Figma "Sign in / 1 choose service" to "12 icloud").
  //   Proton   email and password, then maybe a 2FA code or a human check. Proton's check page
  //            won't load inside openCal, so it is solved on a phone through a QR code, or off
  //            the kiosk in Proton's own window (lib/humanCheck.js).
  //   Google   no sign-in: the steps to copy a calendar's secret address, then Paste a share link.
  //   Outlook  no sign-in either: the steps to publish a calendar and copy its ICS link. The
  //            backend can sign in with a code (page 12 of the diagrams), but that needs openCal
  //            registered with Microsoft, so the screen doesn't offer it.
  //   iCloud   the Apple ID email and an app-specific password, never the Apple ID password.
  // A password lives only in its field until Sign in, is sent once and the field is cleared at
  // once, so it is never kept in the page, browser storage or the URL (docs/security.md). Last,
  // the account's calendars are picked and given to people.
  import { onMount, tick } from 'svelte';
  import Icon from '../components/Icon.svelte';
  import Toggle from '../components/Toggle.svelte';
  import Flow from './Flow.svelte';
  import PersonPicker from './PersonPicker.svelte';
  import Steps from './Steps.svelte';
  import {
    addAccountCalendar,
    getAccountCalendars,
    getAccounts,
    icloudConnect,
    protonConnect,
    protonTwoFactor,
    protonVerified
  } from '../lib/api.js';
  import { checkWays, isKiosk, openCheckWindow, qrCode } from '../lib/humanCheck.js';
  import { keyboardState } from '../lib/keyboardState.svelte.js';
  import {
    addLabel,
    CODE_LENGTH,
    codeReady,
    deleteDigit,
    LINK_STEPS,
    plainError,
    serviceOf,
    SERVICES,
    signingSteps,
    startPicks,
    typeDigit
  } from '../lib/signin.js';

  // account: set when reconnecting, which skips the service list and fills in the name.
  // onsharelink: Google's Paste the link. ondone(added) runs once the calendars are added.
  let { people, personId = null, sources = [], account = null, onback, onclose, onsharelink, ondone } = $props();

  // 'service', 'password', 'signing', 'verify', 'code', 'link', 'icloud' or 'pick'.
  let screen = $state('service');
  // Which service: 'proton' or 'icloud' to sign in, 'google' or 'outlook' for the link steps.
  let service = $state('proton');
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
  // How many steps of "Signing in" are done.
  let progress = $state(0);

  let signedInAs = $state('');
  let serviceName = $derived(SERVICES.find((s) => s.key === service)?.name ?? 'Proton');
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
  let linkSteps = $derived(LINK_STEPS[service]);
  let steps = $derived(signingSteps(service, progress));

  async function focus(id) {
    await tick();
    document.getElementById(id)?.focus();
  }

  function choose(key) {
    problem = '';
    service = key;
    if (LINK_STEPS[key]) {
      screen = 'link';
      return;
    }
    screen = key === 'icloud' ? 'icloud' : 'password';
    focus(key === 'icloud' ? (username ? 'icloud-password' : 'icloud-email') : username ? 'proton-password' : 'proton-username');
  }

  function toServices() {
    screen = 'service';
    problem = '';
    password = '';
  }

  // ---------- Proton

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

  // ---------- iCloud

  async function signInICloud(e) {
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
      const result = await icloudConnect(username.trim(), secret);
      accountId = result.account_id;
      signedInAs = username.trim();
      progress = 1;
      await loadCalendars();
    } catch (error) {
      screen = 'icloud';
      problem =
        error.status === 401
          ? 'Apple didn’t accept that. Check the email, and use an app-specific password.'
          : plainError(error);
      focus('icloud-password');
    } finally {
      busy = false;
    }
  }

  // ---------- every service

  async function loadCalendars() {
    screen = 'signing';
    progress = service === 'proton' ? 2 : 1;
    try {
      const calendars = await getAccountCalendars(accountId);
      picks = startPicks(calendars, people, personId, sources, accountId);
      if (picks.length === 0) return ondone([]);
      progress += 1;
      screen = 'pick';
    } catch (error) {
      screen = service === 'icloud' ? 'icloud' : 'password';
      problem = plainError(error);
    }
  }

  async function addCalendars() {
    if (busy || !chosen.length) return;
    busy = true;
    problem = '';
    const added = [];
    try {
      for (const pick of chosen) {
        const source = await addAccountCalendar({
          account_id: accountId,
          calendar_id: pick.id,
          person_id: pick.person,
          name: pick.name,
          writable: writable && pick.canWrite
        });
        added.push(source);
        picks = picks.map((p) => (p.id === pick.id ? { ...p, on: false, added: true } : p));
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
    if (account) {
      username = account.label ?? '';
      choose(serviceOf(account));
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
    {#each SERVICES as item (item.key)}
      <button class="service" disabled={!item.ready} onclick={() => choose(item.key)}>
        <span class="service-words">
          <span class="service-name">{item.name}</span>
          <span class="setting-hint">{item.ready ? item.note : `${item.note} Coming later.`}</span>
        </span>
        <span class="chevron"><Icon name="forward" size={22} /></span>
      </button>
    {/each}
  </Flow>
{:else if screen === 'link'}
  <Flow
    where="Add a calendar"
    tag={linkSteps.name}
    onback={account ? onback : toServices}
    {onclose}
    title={linkSteps.title}
    lead={linkSteps.lead}
  >
    {#snippet hint()}<Icon name="private" size={20} />Keep the link private. Anyone who has it can see the calendar.{/snippet}
    {#snippet actions()}
      <button class="pill-button primary" onclick={onsharelink}>Paste the link</button>
      <button class="pill-button" onclick={account ? onback : toServices}>Cancel</button>
    {/snippet}
    <div class="link-steps">
      <span class="link-head">{linkSteps.head}</span>
      {#each linkSteps.steps as words, i (i)}
        <div class="link-step">
          <span class="step-number">{i + 1}</span>
          <span>{words}</span>
        </div>
      {/each}
      <p class="link-note"><Icon name={linkSteps.noteIcon} size={18} />{linkSteps.note}</p>
    </div>
  </Flow>
{:else if screen === 'icloud'}
  <Flow
    where="Add a calendar"
    tag="iCloud"
    onback={account ? onback : toServices}
    {onclose}
    title="Sign in to iCloud"
    lead="Use an app-specific password, not your Apple ID password. Make one at account.apple.com under Sign-In and Security."
  >
    {#snippet hint()}<Icon name="private" size={20} />The app password is kept encrypted on this device.{/snippet}
    <form class="signin-form" onsubmit={signInICloud}>
      <div class="field">
        <label class="field-label" for="icloud-email">Apple ID email</label>
        <input
          id="icloud-email"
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
        <label class="field-label" for="icloud-password">App-specific password</label>
        <div class="secret">
          <input
            id="icloud-password"
            class="field-input"
            class:wrong={!!problem}
            type={showPassword ? 'text' : 'password'}
            maxlength="100"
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
{:else if screen === 'password'}
  <Flow
    where="Add a calendar"
    tag="Proton"
    onback={account ? onback : toServices}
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
    tag={serviceName}
    title="Signing in"
    lead={service === 'proton'
      ? 'openCal is opening your Proton calendars. Proton keeps them encrypted, so this takes a few seconds.'
      : `openCal is finding your ${serviceName} calendars.`}
  >
    {#snippet hint()}
      <Icon name="private" size={20} />{service === 'proton'
        ? 'openCal forgets your password when this finishes.'
        : service === 'icloud'
          ? 'The app password is kept encrypted on this device.'
          : ''}
    {/snippet}
    <Steps {steps} />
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
    tag={serviceName}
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
  .link-steps {
    display: flex;
    flex-direction: column;
    padding: 12px;
    border-radius: 24px;
    background: var(--theme-surface);
  }

  .link-head {
    padding: 18px 16px;
    color: var(--theme-muted);
    font-size: 15px;
    font-weight: 800;
  }

  .link-step {
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 72px;
    padding: 0 16px;
    font-size: 18px;
    font-weight: 700;
  }

  .step-number {
    flex: none;
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    background: var(--theme-raised);
    font-size: 17px;
    font-weight: 800;
  }

  .link-note {
    display: flex;
    align-items: flex-start;
    gap: 10px;
    margin: 0;
    padding: 14px 16px;
    color: var(--theme-muted);
    font-size: 15px;
    font-weight: 700;
    line-height: 22px;
  }

  .link-note :global(svg) {
    flex: none;
    margin-top: 2px;
  }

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
