// openCal's on-screen keyboard (Figma "Event editor / 8 keyboard"). The wall has no keyboard, so
// every text field types through this one. The layers and the key handling live here; the
// component only draws them and writes the result into the focused field.
//
// Keys: { kind, label, text? }. kind is 'char', 'space', 'shift', 'delete', 'layer' (to: the
// layer it opens) or 'action' (Next moves to the next field, Done closes the keyboard).

export const KEYBOARD_HEIGHT = 286;

const chars = (row) => row.split(' ').map((c) => ({ kind: 'char', label: c, text: c }));
const layer = (label, to) => ({ kind: 'layer', label, to, wide: true });
const SHIFT = { kind: 'shift', label: 'Shift', wide: true };
const DELETE = { kind: 'delete', label: 'Delete', wide: true };
const bottom = (left, action, email) => [
  left,
  email ? { kind: 'char', label: '@', text: '@' } : { kind: 'char', label: ',', text: ',' },
  { kind: 'space', label: 'Space', text: ' ' },
  { kind: 'char', label: '.', text: '.' },
  { kind: 'action', label: action, wide: true }
];

/**
 * The four rows of a layer: 'letters', 'numbers' or 'symbols'. An email field gets @ where the
 * comma is (Figma "Sign in / 3 password").
 */
export function keyRows(name, action = 'Done', { email = false } = {}) {
  if (name === 'numbers') {
    return [
      chars('1 2 3 4 5 6 7 8 9 0'),
      chars('- / : ; ( ) $ & @ "'),
      [layer('#+=', 'symbols'), ...chars('? ! ’ % + = *'), DELETE],
      bottom(layer('ABC', 'letters'), action, email)
    ];
  }
  if (name === 'symbols') {
    return [
      chars('[ ] { } # ^ _ \\ | ~'),
      chars('< > € £ ¥ • ° … ¿ ¡'),
      [layer('123', 'numbers'), ...chars('§ © ® ™ ¢ ‘ “'), DELETE],
      bottom(layer('ABC', 'letters'), action, email)
    ];
  }
  return [
    chars('q w e r t y u i o p'),
    chars('a s d f g h j k l'),
    [SHIFT, ...chars('z x c v b n m'), DELETE],
    bottom(layer('123', 'numbers'), action, email)
  ];
}

/** The label a letter key shows, capital while Shift is on. */
export function keyLabel(key, shift) {
  return key.kind === 'char' && shift ? key.label.toUpperCase() : key.label;
}

const TYPING = new Set(['text', 'search', 'url', 'email', 'password', 'tel', '']);

/** Whether the keyboard should open for this element. */
export function isTypingField(el) {
  if (!el || el.disabled || el.readOnly) return false;
  if (el.dataset?.keyboard === 'off') return false;
  if (el.tagName === 'TEXTAREA') return true;
  return el.tagName === 'INPUT' && TYPING.has((el.getAttribute('type') || '').toLowerCase());
}

/** The layer a field starts on: numbers for number fields, letters for the rest. */
export function startLayer(el) {
  const mode = el?.getAttribute?.('inputmode');
  return mode === 'decimal' || mode === 'numeric' || el?.getAttribute?.('type') === 'tel' ? 'numbers' : 'letters';
}

/** Shift starts on for an empty field that takes words, like a title or a name. */
export function startShift(el, value) {
  if (value) return false;
  const type = (el?.getAttribute?.('type') || 'text').toLowerCase();
  return type === 'text' && el?.getAttribute?.('autocapitalize') !== 'off' && startLayer(el) === 'letters';
}

/**
 * Applies a key to a field. `field` is { value, start, end, layer, shift } with start and end
 * the selection. Returns the next field state. Next and Done are left to the caller.
 */
export function press(field, key) {
  const { value, start, end } = field;
  if (key.kind === 'shift') return { ...field, shift: !field.shift };
  if (key.kind === 'layer') return { ...field, layer: key.to, shift: false };
  if (key.kind === 'delete') {
    if (start !== end) return { ...field, value: value.slice(0, start) + value.slice(end), end: start };
    if (start === 0) return field;
    // Remove a whole character, even one made of two UTF-16 units.
    const before = Array.from(value.slice(0, start));
    before.pop();
    const cut = before.join('').length;
    return { ...field, value: value.slice(0, cut) + value.slice(end), start: cut, end: cut };
  }
  if (key.kind === 'char' || key.kind === 'space') {
    const text = field.shift && key.kind === 'char' ? key.text.toUpperCase() : key.text;
    const at = start + text.length;
    return { ...field, value: value.slice(0, start) + text + value.slice(end), start: at, end: at, shift: false };
  }
  return field;
}

/**
 * The action key on the last field: Done, or the field's own word from `data-keyboard-action`
 * ("Connect", "Sign in"), which submits its form.
 */
export function lastAction(el) {
  return el?.dataset?.keyboardAction || 'Done';
}

/** An email field types @ on the bottom row. */
export const isEmailField = (el) => (el?.getAttribute?.('type') || '').toLowerCase() === 'email' || el?.getAttribute?.('inputmode') === 'email';

/** The typing field after `current` in the same form, or null when it is the last one. */
export function nextField(fields, current) {
  const i = fields.indexOf(current);
  return i >= 0 && i < fields.length - 1 ? fields[i + 1] : null;
}
