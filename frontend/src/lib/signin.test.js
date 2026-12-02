import { describe, expect, it } from 'vitest';
import {
  addLabel,
  codeReady,
  deleteDigit,
  LINK_STEPS,
  plainError,
  serviceOf,
  SERVICES,
  signingSteps,
  startPicks,
  typeDigit
} from './signin.js';

describe('sign in', () => {
  it('every service can be picked, and Google says it is a share link', () => {
    expect(SERVICES.filter((s) => s.ready).map((s) => s.key)).toEqual(['proton', 'google', 'outlook', 'icloud']);
    expect(SERVICES.find((s) => s.key === 'google').note).toMatch(/share link\. Read only/);
  });

  it('reconnects an account on its own service', () => {
    expect(serviceOf({ provider: 'microsoft' })).toBe('outlook');
    expect(serviceOf({ provider: 'icloud' })).toBe('icloud');
    expect(serviceOf({ provider: 'proton' })).toBe('proton');
    expect(serviceOf(null)).toBe('proton');
  });

  it('adds Google and Outlook by their share link', () => {
    expect(Object.keys(LINK_STEPS)).toEqual(['google', 'outlook']);
    expect(SERVICES.find((s) => s.key === 'outlook').note).toMatch(/share link\. Read only/);
    expect(LINK_STEPS.outlook.steps[2]).toBe('Copy the ICS link, not the HTML one');
    for (const service of Object.values(LINK_STEPS)) {
      expect(service.steps.at(-1)).toBe('Back here, tap Paste the link and add it');
    }
  });

  it('has fewer signing in steps when there is nothing to unlock', () => {
    expect(signingSteps('proton', 2).map((s) => s.state)).toEqual(['done', 'done', 'active']);
    expect(signingSteps('icloud', 1).map((s) => s.words)).toEqual(['Signed in', 'Finding your calendars']);
  });

  it('types a 6 digit code on the pad', () => {
    let code = '';
    for (const d of '4812339') code = typeDigit(code, d);
    expect(code).toBe('481233');
    expect(codeReady(code)).toBe(true);
    expect(codeReady(deleteDigit(code))).toBe(false);
    expect(typeDigit('12', 'x')).toBe('12');
  });

  it('labels the add button with the count', () => {
    expect(addLabel(4)).toBe('Add 4 calendars');
    expect(addLabel(1)).toBe('Add 1 calendar');
    expect(addLabel(0)).toBe('Add calendars');
  });

  it('picks every calendar for the person whose Add calendar was tapped', () => {
    const calendars = [
      { id: 'a', name: 'Alex', color: '#2F6FEB' },
      { id: 'w', name: 'Work' }
    ];
    const people = [{ id: 1 }, { id: 2 }];
    expect(startPicks(calendars, people, 2)).toEqual([
      { id: 'a', name: 'Alex', color: '#2F6FEB', canWrite: true, on: true, person: 2 },
      { id: 'w', name: 'Work', color: null, canWrite: true, on: true, person: 2 }
    ]);
    expect(startPicks(calendars, people, null)[0].person).toBe(1);
    expect(startPicks(calendars, [], null)[0].person).toBeNull();
  });

  it('remembers which calendars the service lets openCal change', () => {
    const picks = startPicks([{ id: 'h', name: 'Holidays', can_write: false }, { id: 'c', name: 'Calendar', can_write: true }], [], null);
    expect(picks.map((p) => p.canWrite)).toEqual([false, true]);
  });

  it('leaves out calendars this account already shows', () => {
    const calendars = [{ id: 'a', name: 'Alex' }, { id: 'w', name: 'Work' }];
    const sources = [{ account_id: 7, name: 'Work' }, { account_id: 8, name: 'Alex' }];
    expect(startPicks(calendars, [], null, sources, 7).map((c) => c.id)).toEqual(['a']);
  });

  it('uses the server words, or a plain line when nothing answered', () => {
    expect(plainError(Object.assign(new Error('That 2FA code didn’t work.'), { status: 401 }))).toBe('That 2FA code didn’t work.');
    expect(plainError(new Error('The operation timed out'))).toMatch(/couldn’t reach/);
  });
});
