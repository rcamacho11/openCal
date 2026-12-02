import { describe, expect, it } from 'vitest';
import { isEmailField, isTypingField, keyLabel, keyRows, lastAction, nextField, press, startLayer, startShift } from './keyboard.js';

const key = (rows, label) => rows.flat().find((k) => k.label === label);
const letters = keyRows('letters');
const field = (value, start = value.length, end = start) => ({ value, start, end, layer: 'letters', shift: false });

// A stand-in for an <input> or <textarea>: there is no DOM in these tests.
function el(tagName, attrs = {}, extra = {}) {
  return {
    tagName,
    disabled: false,
    readOnly: false,
    dataset: {},
    getAttribute: (name) => attrs[name] ?? null,
    ...extra
  };
}

describe('keyRows', () => {
  it('matches the Figma layers: four rows with the action bottom right', () => {
    expect(letters.map((r) => r.map((k) => k.label).join(' '))).toEqual([
      'q w e r t y u i o p',
      'a s d f g h j k l',
      'Shift z x c v b n m Delete',
      '123 , Space . Done'
    ]);
    expect(keyRows('numbers', 'Next')[3].map((k) => k.label)).toEqual(['ABC', ',', 'Space', '.', 'Next']);
    expect(keyRows('numbers')[2][0]).toMatchObject({ kind: 'layer', to: 'symbols' });
    expect(keyRows('symbols')[2][0]).toMatchObject({ kind: 'layer', to: 'numbers' });
    expect(keyRows('symbols')[1].map((k) => k.label).join('')).toBe('<>€£¥•°…¿¡');
  });

  it('shows capitals while Shift is on', () => {
    expect(keyLabel(key(letters, 'q'), true)).toBe('Q');
    expect(keyLabel(key(letters, 'Delete'), true)).toBe('Delete');
  });
});

describe('press', () => {
  it('types at the caret and moves it', () => {
    expect(press(field('Pizza ni'), key(letters, 'g'))).toMatchObject({ value: 'Pizza nig', start: 9, end: 9 });
    expect(press(field('Pizza', 0), key(letters, 'a'))).toMatchObject({ value: 'aPizza', start: 1 });
    expect(press(field('Pizza'), key(letters, 'Space'))).toMatchObject({ value: 'Pizza ' });
  });

  it('replaces a selection', () => {
    expect(press(field('Pizza night', 0, 5), key(letters, 'm'))).toMatchObject({ value: 'm night', start: 1, end: 1 });
  });

  it('types one capital after Shift, then goes back to small letters', () => {
    const shifted = press(field(''), key(letters, 'Shift'));
    expect(shifted.shift).toBe(true);
    const typed = press(shifted, key(letters, 'p'));
    expect(typed).toMatchObject({ value: 'P', shift: false });
    expect(press(typed, key(letters, 'i')).value).toBe('Pi');
  });

  it('deletes the character before the caret, or the selection', () => {
    expect(press(field('Pizza'), key(letters, 'Delete'))).toMatchObject({ value: 'Pizz', start: 4, end: 4 });
    expect(press(field('Pizza', 0), key(letters, 'Delete'))).toMatchObject({ value: 'Pizza', start: 0 });
    expect(press(field('Pizza', 1, 3), key(letters, 'Delete'))).toMatchObject({ value: 'Pza', start: 1, end: 1 });
    expect(press(field('Hi 😀'), key(letters, 'Delete')).value).toBe('Hi ');
  });

  it('changes layer and turns Shift off', () => {
    const next = press({ ...field('a'), shift: true }, key(letters, '123'));
    expect(next).toMatchObject({ layer: 'numbers', shift: false, value: 'a' });
    expect(press(field('Room '), key(keyRows('numbers'), '4')).value).toBe('Room 4');
  });

  it('leaves the text alone for Next and Done', () => {
    const f = field('Pizza');
    expect(press(f, key(letters, 'Done'))).toBe(f);
  });
});

describe('fields', () => {
  it('opens for text fields only', () => {
    expect(isTypingField(el('INPUT'))).toBe(true);
    expect(isTypingField(el('INPUT', { type: 'url' }))).toBe(true);
    expect(isTypingField(el('INPUT', { type: 'password' }))).toBe(true);
    expect(isTypingField(el('TEXTAREA'))).toBe(true);
    expect(isTypingField(el('INPUT', { type: 'checkbox' }))).toBe(false);
    expect(isTypingField(el('BUTTON'))).toBe(false);
    expect(isTypingField(el('INPUT', {}, { readOnly: true }))).toBe(false);
    expect(isTypingField(el('INPUT', {}, { dataset: { keyboard: 'off' } }))).toBe(false);
    expect(isTypingField(null)).toBe(false);
  });

  it('starts number fields on numbers', () => {
    expect(startLayer(el('INPUT', { inputmode: 'decimal' }))).toBe('numbers');
    expect(startLayer(el('INPUT', { type: 'url', inputmode: 'url' }))).toBe('letters');
  });

  it('starts with a capital in an empty field for words', () => {
    expect(startShift(el('INPUT'), '')).toBe(true);
    expect(startShift(el('INPUT'), 'Jo')).toBe(false);
    expect(startShift(el('INPUT', { type: 'url' }), '')).toBe(false);
    expect(startShift(el('INPUT', { autocapitalize: 'off' }), '')).toBe(false);
  });

  it('finds the next field in the form', () => {
    expect(nextField(['name', 'link'], 'name')).toBe('link');
    expect(nextField(['name', 'link'], 'link')).toBe(null);
    expect(nextField([], 'name')).toBe(null);
  });
});

describe('words on the action key', () => {
  it('uses the field word on the last field, and @ for email', () => {
    expect(lastAction({ dataset: { keyboardAction: 'Connect' } })).toBe('Connect');
    expect(lastAction({ dataset: {} })).toBe('Done');
    expect(keyRows('letters', 'Next', { email: true })[3].map((k) => k.label)).toEqual(['123', '@', 'Space', '.', 'Next']);
    expect(keyRows('numbers', 'Done', { email: true })[3][1].label).toBe('@');
    expect(isEmailField({ getAttribute: (name) => (name === 'type' ? 'email' : null) })).toBe(true);
    expect(isEmailField({ getAttribute: () => null })).toBe(false);
  });
});
