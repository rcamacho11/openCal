import { describe, expect, it } from 'vitest';
import { addLabel, codeReady, deleteDigit, plainError, SERVICES, startPicks, typeDigit } from './signin.js';

describe('sign in', () => {
  it('only Proton works for now', () => {
    expect(SERVICES.filter((s) => s.ready).map((s) => s.key)).toEqual(['proton']);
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
      { id: 'a', name: 'Alex', color: '#2F6FEB', on: true, person: 2 },
      { id: 'w', name: 'Work', color: null, on: true, person: 2 }
    ]);
    expect(startPicks(calendars, people, null)[0].person).toBe(1);
    expect(startPicks(calendars, [], null)[0].person).toBeNull();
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
