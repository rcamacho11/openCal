// openCal settings: people and calendars, and device settings, at 1280 x 800 in light and dark.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js settings.js --out out --file openCal
//
// Settings opens from the gear in the header. Two tabs share one top bar:
//   People and calendars  people on the left, the chosen person's calendars on the right
//   Device                Wi-Fi, date and time, location, theme, week start, how often calendars
//                         are checked
// Add calendar opens Add a calendar: sign in, a share link, or a file from a USB stick.
// Tapping a calendar or Edit person opens a sheet from the bottom over the dimmed screen, like
// event details. Rows come from GET /api/sources (docs/api.md). Share links are never shown back
// once saved (docs/security.md), so the share link sheet only offers to replace one.

var BODY_H = H - PY * 2 - 52 - 20;
var LEFT_W = 400;
var SHEET_W = 720;
var KB_H = 286;

var PEOPLE = [['Alex', '4 calendars'], ['Jordan', '2 calendars'], ['Maya', '2 calendars'], ['Leo', '1 calendar'], ['Family', '3 calendars']];
var PERSON_KEYS = ['blue', 'purple', 'rose', 'green', 'amber', 'teal', 'orange', 'slate'];

// Alex's calendars. status: [dot token, words]. edit: writing is turned on.
var CALENDARS = [
  { name: 'Alex', source: 'Proton', status: ['theme/success', 'Synced 2 min ago'], on: true, edit: true },
  { name: 'Work', source: 'Proton', status: ['theme/success', 'Synced 2 min ago'], on: true, edit: false },
  { name: 'Soccer club', source: 'Share link', status: ['theme/error', 'Could not reach this link. Tap to check it.'], on: true, edit: false },
  { name: 'School events', source: 'File', status: ['theme/muted', 'Turned off, so its events are hidden'], on: false, edit: false }
];

// The same calendars while Alex's Proton sign-in needs reconnecting. Writing pauses until then.
var WAITING = ['theme/error', 'Waiting to reconnect. Showing events from Nov 30.'];
var CALENDARS_RECONNECT = [
  { name: 'Alex', source: 'Proton', status: WAITING, on: true, edit: false },
  { name: 'Work', source: 'Proton', status: WAITING, on: true, edit: false },
  CALENDARS[2],
  CALENDARS[3]
];

// ---------- pieces ----------

function segmented(parent, items, selected, ctx) {
  var f = al(parent, { name: 'Switch', dir: 'H', gap: 4, px: 4, py: 4, fill: 'theme/raised', radius: 999 }, ctx);
  items.forEach(function (label) {
    var on = label === selected;
    var s = al(f, { name: label, dir: 'H', px: 18, h: 44, radius: 999, align: 'CENTER', fill: on ? 'theme/surface' : null }, ctx);
    s.counterAxisSizingMode = 'FIXED';
    if (on) s.effects = [{ type: 'DROP_SHADOW', color: { r: 0, g: 0, b: 0, a: 0.12 }, offset: { x: 0, y: 1 }, radius: 3, spread: 0, visible: true, blendMode: 'NORMAL' }];
    txt(s, label, { size: 15, weight: 'xbold', token: on ? 'theme/text' : 'theme/muted' }, ctx);
  });
  return f;
}

function toggle(parent, on, ctx) {
  var t = al(parent, { name: on ? 'Switch on' : 'Switch off', dir: 'H', px: 4, w: 60, h: 36, radius: 18, align: 'CENTER', justify: on ? 'MAX' : 'MIN', fill: on ? 'theme/accent' : 'theme/line' }, ctx);
  circle(t, 28, 'theme/surface', ctx);
  return t;
}

function chip(parent, label, ctx, token) {
  var c = al(parent, { name: 'Source chip: ' + label, dir: 'H', px: 12, h: 28, fill: 'theme/raised', radius: 999, align: 'CENTER' }, ctx);
  c.counterAxisSizingMode = 'FIXED';
  txt(c, label, { size: 13, weight: 'xbold', token: token || 'theme/text' }, ctx);
  return c;
}

function divider(parent, ctx) {
  var r = figma.createRectangle();
  r.name = 'Line';
  r.resize(10, 1);
  fill(r, 'theme/line', ctx);
  parent.appendChild(r);
  r.layoutAlign = 'STRETCH';
  return r;
}

function filler(parent) {
  var s = space(parent, 1, 1);
  s.layoutGrow = 1;
  return s;
}

// A setting: a label and a hint on the left, the control on the right.
function settingRow(parent, label, hintText, ctx, h) {
  var r = al(parent, { name: label, dir: 'H', gap: 24, h: h || 84, align: 'CENTER' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  var w = al(r, { name: 'Words', dir: 'V', gap: 3 }, ctx);
  w.layoutGrow = 1;
  txt(w, label, { size: 18, weight: 'xbold' }, ctx);
  if (hintText) txt(w, hintText, { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  return r;
}

// A person color to pick. The chosen one has a ring and a check.
function swatch(parent, key, chosen, ctx) {
  var holder = al(parent, { name: key, dir: 'H', w: 48, h: 48, radius: 24, align: 'CENTER', justify: 'CENTER' }, ctx);
  if (chosen) { stroke(holder, 'person/' + key, ctx, 2); holder.strokeAlign = 'INSIDE'; }
  var dot = al(holder, { name: 'Color', dir: 'H', w: chosen ? 36 : 40, h: chosen ? 36 : 40, radius: 20, fill: 'person/' + key, align: 'CENTER', justify: 'CENTER' }, ctx);
  if (chosen) icon(dot, 'done', 20, 'theme/onAccent', ctx);
  return holder;
}

function personPicker(parent, chosen, ctx) {
  var r = al(parent, { name: 'Person', dir: 'H', gap: 4, align: 'CENTER' }, ctx);
  HOUSEHOLD.forEach(function (p) {
    var holder = bubble(r, p[0], 36, true, ctx);
    if (p[0] !== chosen) { holder.strokes = []; holder.fills = []; holder.opacity = 0.35; }
  });
  return r;
}

// sync: which Sync now state to draw, from SYNC_STATES. Defaults to idle.
function settingsBar(parent, tab, ctx, sync) {
  sync = sync || SYNC_STATES[0];
  var t = al(parent, { name: 'Top bar', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(t);
  var l = al(t, { name: 'Back, title and tabs', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  iconButton(l, 'back', 'Back to the calendar', ctx);
  txt(l, 'Settings', { size: 28, weight: 'xbold' }, ctx);
  space(l, 8, 1);
  segmented(l, ['People and calendars', 'Device'], tab, ctx);
  var r = al(t, { name: 'Sync', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  syncButton(r, sync, ctx);
  return t;
}

// The Sync now button says what it is doing. Tap it: the arrows spin and it reads Syncing….
// When the sync answers, a green check and Synced for 2 seconds, then back to Sync now.
// Each change of words and icon is a quick fade. The button is the only sync status here.
var SYNC_STATES = [
  { key: 'idle', caption: '1  Ready. Tap to check every calendar now.', words: 'Sync now', icon: 'sync' },
  { key: 'syncing', caption: '2  Tapped. The arrows spin until the sync answers. Tapping again does nothing.', words: 'Syncing…', icon: 'sync', spin: true },
  { key: 'done', caption: '3  Done. A check for 2 seconds, then back to 1. Each change fades from one to the next.', words: 'Synced', icon: 'done', iconToken: 'theme/success' }
];

function syncButton(parent, sync, ctx) {
  var b = button(parent, sync.words, 'secondary', ctx);
  b.name = 'Sync now: ' + sync.key;
  var i = icon(null, sync.icon, 22, sync.iconToken || 'theme/text', ctx);
  b.insertChild(0, i);
  if (sync.spin) i.rotation = -60;
  // One width for every state, so the bar does not jump as the words change.
  b.primaryAxisSizingMode = 'FIXED';
  b.primaryAxisAlignItems = 'CENTER';
  b.resize(172, 52);
  return b;
}

function panel(parent, name, w, ctx, h) {
  h = h || BODY_H;
  var p = al(parent, { name: name, dir: 'V', gap: 6, h: h, fill: 'theme/surface', radius: 20 }, ctx);
  p.paddingLeft = p.paddingRight = p.paddingTop = p.paddingBottom = 20;
  if (w) { p.resize(w, h); p.primaryAxisSizingMode = 'FIXED'; p.counterAxisSizingMode = 'FIXED'; }
  else p.layoutGrow = 1;
  return p;
}

// ---------- People and calendars ----------

function personRow(parent, p, chosen, ctx) {
  var r = al(parent, { name: p[0], dir: 'H', gap: 14, px: 14, h: 72, radius: 14, align: 'CENTER', fill: chosen ? 'theme/raised' : null }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  bubble(r, p[0], 44, false, ctx);
  var w = al(r, { name: 'Words', dir: 'V', gap: 2 }, ctx);
  w.layoutGrow = 1;
  txt(w, p[0], { size: 18, weight: 'xbold' }, ctx);
  txt(w, p[1], { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  icon(r, 'forward', 22, 'theme/muted', ctx);
  return r;
}

function calendarRow(parent, c, ctx) {
  var r = al(parent, { name: c.name, dir: 'H', gap: 20, h: 84, align: 'CENTER' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  var w = al(r, { name: 'Words', dir: 'V', gap: 6 }, ctx);
  w.layoutGrow = 1;
  var top = al(w, { name: 'Name and source', dir: 'H', gap: 10, align: 'CENTER' }, ctx);
  txt(top, c.name, { size: 18, weight: 'xbold', token: c.on ? 'theme/text' : 'theme/muted' }, ctx);
  chip(top, c.source, ctx, c.on ? 'theme/text' : 'theme/muted');
  var st = al(w, { name: 'Status', dir: 'H', gap: 8, align: 'CENTER' }, ctx);
  circle(st, 10, c.status[0], ctx);
  txt(st, c.status[1], { size: 14, weight: 'bold', token: c.status[0] === 'theme/error' ? 'theme/text' : 'theme/muted' }, ctx);
  if (c.edit) {
    var e = al(r, { name: 'Editing on', dir: 'H', gap: 6, align: 'CENTER' }, ctx);
    icon(e, 'edit', 18, 'theme/muted', ctx);
    txt(e, 'Can edit', { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  }
  toggle(r, c.on, ctx);
  icon(r, 'forward', 22, 'theme/muted', ctx);
  return r;
}

// A Proton sign-in that stopped working (FR-17). Shown across the top of settings, never over
// the calendar. Reconnect opens the Proton password step with the account filled in.
var BANNER_H = 72;
function reconnectBanner(parent, ctx) {
  var r = al(parent, { name: 'Reconnect needed', dir: 'H', gap: 16, h: BANNER_H, fill: 'theme/surface', radius: 20, align: 'CENTER' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  r.paddingLeft = 24;
  r.paddingRight = 10;
  icon(r, 'problem', 26, 'theme/error', ctx);
  var w = al(r, { name: 'Words', dir: 'V', gap: 2 }, ctx);
  w.layoutGrow = 1;
  txt(w, 'Reconnect needed for alex.park@proton.me', { size: 18, weight: 'xbold' }, ctx);
  txt(w, 'Proton stopped accepting the sign-in. Its 4 calendars keep showing their events from Nov 30, 6:05 PM.', { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  button(r, 'Reconnect', 'primary', ctx);
  return r;
}

function peopleFrame(name, ctx, reconnect) {
  var f = screen(name, ctx, 20);
  settingsBar(f, 'People and calendars', ctx);
  if (reconnect) reconnectBanner(f, ctx);
  var bodyH = reconnect ? BODY_H - BANNER_H - 20 : BODY_H;
  var b = al(f, { name: 'Body', dir: 'H', gap: 20, w: W - PX * 2, h: bodyH }, ctx);

  var left = panel(b, 'People', LEFT_W, ctx, bodyH);
  var lh = txt(left, 'People', { size: 20, weight: 'xbold' }, ctx);
  lh.name = 'Panel title';
  space(left, 1, 6);
  PEOPLE.forEach(function (p, i) { personRow(left, p, i === 0, ctx); });
  filler(left);
  button(left, 'Add person', 'secondary', ctx, 'add person');

  var right = panel(b, 'Calendars', 0, ctx, bodyH);
  right.paddingLeft = right.paddingRight = 28;
  right.itemSpacing = 0;
  var head = al(right, { name: 'Person', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  stretch(head);
  bubble(head, 'Alex', 56, false, ctx);
  var hw = al(head, { name: 'Words', dir: 'V', gap: 2 }, ctx);
  hw.layoutGrow = 1;
  txt(hw, 'Alex', { size: 26, weight: 'xbold' }, ctx);
  txt(hw, 'Blue, first on the people bar', { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  button(head, 'Edit person', 'secondary', ctx, 'edit');
  space(right, 1, 16);
  (reconnect ? CALENDARS_RECONNECT : CALENDARS).forEach(function (c) {
    divider(right, ctx);
    var row = calendarRow(right, c, ctx);
    if (!c.on) row.findOne(function (n) { return n.name === 'Words'; }).opacity = 0.7;
  });
  divider(right, ctx);
  filler(right);
  button(right, 'Add calendar', 'primary', ctx, 'add');
  retheme(f, ctx);
  return f;
}

// ---------- sheets over people and calendars ----------

function sheetShell(title, ctx, chipLabel, person) {
  var s = al(null, { name: 'Sheet', dir: 'V', gap: 0, w: SHEET_W, fill: 'theme/surface' }, ctx);
  s.paddingLeft = s.paddingRight = 32;
  s.paddingTop = 24;
  s.paddingBottom = 28;
  s.topLeftRadius = s.topRightRadius = 20;
  s.bottomLeftRadius = s.bottomRightRadius = 0;
  stroke(s, 'theme/line', ctx, 1);
  s.strokeAlign = 'INSIDE';
  s.strokeBottomWeight = 0;
  var top = al(s, { name: 'Title row', dir: 'H', gap: 14, align: 'CENTER' }, ctx);
  stretch(top);
  if (person) bubble(top, person, 44, false, ctx);
  txt(top, title, { size: 28, weight: 'xbold' }, ctx).name = 'Title';
  if (chipLabel) chip(top, chipLabel, ctx);
  filler(top);
  iconButton(top, 'close', 'Close', ctx);
  return s;
}

function sheetActions(s, ctx) {
  divider(s, ctx);
  var foot = al(s, { name: 'Actions', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  stretch(foot);
  foot.paddingTop = 20;
  return foot;
}

function overlay(name, baseName, s, ctx) {
  removeNode(name);
  var base = findScreen(baseName);
  var f = base.clone();
  f.name = name;
  figma.currentPage.appendChild(f);
  var dim = figma.createRectangle();
  dim.name = 'Dim (tap to close)';
  dim.resize(W, H);
  dim.fills = solid('theme/background', ctx);
  dim.opacity = 0.6;
  f.appendChild(dim);
  dim.layoutPositioning = 'ABSOLUTE';
  dim.x = 0;
  dim.y = 0;
  f.appendChild(s);
  s.layoutPositioning = 'ABSOLUTE';
  s.x = (W - SHEET_W) / 2;
  s.y = H - s.height;
  retheme(s, ctx);
  return f;
}

// kind: 'proton' (can write, editing switch), 'link' (read only, link kept private, can't be
// reached) or 'google-public' (a Google public address for a calendar that isn't public, so
// Google answers "not found").
function calendarSheet(name, baseName, kind, ctx) {
  var link = kind !== 'proton';
  var gp = kind === 'google-public';
  var s = sheetShell(gp ? 'Formula 1' : link ? 'Soccer club' : 'Work', ctx, link ? 'Share link' : 'Proton');
  var st = al(s, { name: 'Status', dir: 'H', gap: 10, align: 'MIN' }, ctx);
  stretch(st);
  st.paddingTop = 8;
  st.paddingBottom = 12;
  var dot = al(st, { name: 'Dot', dir: 'H', w: 10, h: 22, align: 'CENTER' }, ctx);
  circle(dot, 10, link ? 'theme/error' : 'theme/success', ctx);
  var stw = para(st, gp
    ? 'Google says this calendar isn’t public, so openCal can’t read it. Replace the link with its Secret address in iCal format, or the link you subscribed with.'
    : link
    ? 'Could not reach this link since Nov 30, 6:05 PM. Its events from then stay on the wall. If the link was turned off, replace it.'
    : 'Synced 2 min ago. 52 events coming up.', SHEET_W - 64 - 20, { size: 15, weight: 'bold', lineHeight: 22, token: link ? 'theme/text' : 'theme/muted' }, ctx);
  stw.layoutGrow = 1;

  divider(s, ctx);
  toggle(settingRow(s, 'Show on the wall', 'Off keeps it saved but hides its events.', ctx), true, ctx);
  divider(s, ctx);
  personPicker(settingRow(s, 'Whose calendar', '', ctx), 'Alex', ctx);
  divider(s, ctx);
  var color = settingRow(s, 'Color', 'Same as Alex', ctx);
  var sw = al(color, { name: 'Colors', dir: 'H', gap: 2, align: 'CENTER' }, ctx);
  ['blue', 'purple', 'rose', 'green', 'teal'].forEach(function (k) { swatch(sw, k, k === 'blue', ctx); });
  divider(s, ctx);
  if (link) {
    var ro = settingRow(s, 'Editing', 'A share link can only be read.', ctx);
    var lock = al(ro, { name: 'Read only', dir: 'H', gap: 8, align: 'CENTER' }, ctx);
    icon(lock, 'private', 22, 'theme/muted', ctx);
    txt(lock, 'Read only', { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
    divider(s, ctx);
    var lr = settingRow(s, 'Share link', 'Saved and kept private on this device.', ctx);
    button(lr, 'Replace link', 'secondary', ctx, 'share link');
  } else {
    toggle(settingRow(s, 'Add and change events from the wall', 'Off means openCal only shows this calendar.', ctx), true, ctx);
  }
  var foot = sheetActions(s, ctx);
  button(foot, 'Remove calendar', 'secondary', ctx, 'remove');
  para(foot, 'Removes it from openCal only. Nothing changes in ' + (link ? 'the calendar the link points to.' : 'Proton.'), 360, { size: 14, weight: 'bold', token: 'theme/muted', lineHeight: 20 }, ctx);
  return overlay(name, baseName, s, ctx);
}

function personSheet(name, baseName, ctx) {
  var s = sheetShell('Alex', ctx, '', 'Alex');
  space(s, 1, 16);
  var g = al(s, { name: 'Name', dir: 'V', gap: 8 }, ctx);
  g.layoutAlign = 'STRETCH';
  g.paddingBottom = 16;
  txt(g, 'Name', { size: 14, weight: 'xbold', token: 'theme/muted' }, ctx);
  var input = al(g, { name: 'Input', dir: 'H', px: 18, h: 60, radius: 14, align: 'CENTER', fill: 'theme/raised' }, ctx);
  stretch(input);
  input.counterAxisSizingMode = 'FIXED';
  txt(input, 'Alex', { size: 18, weight: 'bold' }, ctx);

  divider(s, ctx);
  var color = settingRow(s, 'Color', '', ctx, 96);
  color.itemSpacing = 12;
  var sw = al(color, { name: 'Colors', dir: 'H', gap: 4, align: 'CENTER' }, ctx);
  PERSON_KEYS.forEach(function (k) { swatch(sw, k, k === 'blue', ctx); });
  divider(s, ctx);
  var order = settingRow(s, 'Place on the people bar', 'First of 5', ctx);
  var mv = al(order, { name: 'Move', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  button(mv, 'Move left', 'secondary', ctx, 'back').opacity = 0.4; // Alex is already first
  button(mv, 'Move right', 'secondary', ctx, 'forward');

  var foot = sheetActions(s, ctx);
  button(foot, 'Remove person', 'secondary', ctx, 'remove');
  para(foot, 'Alex’s 4 calendars stay in openCal until you give them to someone else.', 380, { size: 14, weight: 'bold', token: 'theme/muted', lineHeight: 20 }, ctx);
  return overlay(name, baseName, s, ctx);
}

// ---------- add a share link ----------

function keyboard(frame, ctx) {
  var kb = al(frame, { name: 'Keyboard', dir: 'V', gap: 8, px: 24, py: 20, w: W, h: KB_H, fill: 'theme/raised' }, ctx);
  kb.layoutPositioning = 'ABSOLUTE';
  kb.x = 0;
  kb.y = H - KB_H;
  kb.topLeftRadius = kb.topRightRadius = 24;
  var inner = W - 48;
  var k = (inner - 9 * 8) / 10;
  var wide = (inner - 7 * k - 8 * 8) / 2;
  var rows = [
    [['q'], ['w'], ['e'], ['r'], ['t'], ['y'], ['u'], ['i'], ['o'], ['p']],
    [['a'], ['s'], ['d'], ['f'], ['g'], ['h'], ['j'], ['k'], ['l']],
    [['Shift', wide], ['z'], ['x'], ['c'], ['v'], ['b'], ['n'], ['m'], ['Delete', wide]],
    [['123', wide], ['Paste', wide], ['Space', inner - 3 * wide - k - 4 * 8], ['/'], ['Done', wide, true]]
  ];
  rows.forEach(function (row, i) {
    var r = al(kb, { name: 'Row ' + (i + 1), dir: 'H', gap: 8, w: inner, h: 54, justify: 'CENTER' }, ctx);
    row.forEach(function (key) {
      var accent = !!key[2];
      var small = key[0].length > 1;
      var c = al(r, { name: key[0], dir: 'H', w: key[1] || k, h: 54, radius: 12, align: 'CENTER', justify: 'CENTER', fill: accent ? 'theme/accent' : (small ? 'theme/line' : 'theme/surface') }, ctx);
      if (key[0] !== 'Space') txt(c, key[0], { size: small ? 16 : 22, weight: small ? 'xbold' : 'bold', token: accent ? 'theme/onAccent' : 'theme/text' }, ctx);
    });
  });
  return kb;
}

function field(parent, label, value, focus, ctx) {
  var g = al(parent, { name: label, dir: 'V', gap: 8 }, ctx);
  g.layoutAlign = 'STRETCH';
  txt(g, label, { size: 14, weight: 'xbold', token: 'theme/muted' }, ctx);
  var input = al(g, { name: 'Input', dir: 'H', gap: 2, px: 18, h: 60, radius: 14, align: 'CENTER', fill: focus ? 'theme/surface' : 'theme/raised' }, ctx);
  stretch(input);
  input.counterAxisSizingMode = 'FIXED';
  if (focus) { stroke(input, 'theme/accent', ctx, 2); input.strokeAlign = 'INSIDE'; }
  txt(input, value, { size: 18, weight: 'bold' }, ctx);
  if (focus) {
    var caret = figma.createRectangle();
    caret.name = 'Caret';
    caret.resize(2, 26);
    fill(caret, 'theme/accent', ctx);
    input.appendChild(caret);
  }
  return g;
}

// warn: a Google public address was pasted, so a line under the field says it may not work.
function addLinkFrame(name, ctx, warn) {
  var f = screen(name, ctx, 0);
  var t = al(f, { name: 'Top bar', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(t);
  var l = al(t, { name: 'Back and title', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  iconButton(l, 'back', 'Back', ctx);
  txt(l, 'Add a calendar', { size: 18, weight: 'xbold', token: 'theme/muted' }, ctx);
  chip(l, 'Share link', ctx);
  iconButton(t, 'close', 'Close', ctx);

  var leftW = 430;
  var b = al(f, { name: 'Body', dir: 'H', gap: 80, w: W - PX * 2, h: H - PY - 52 - KB_H }, ctx);
  b.counterAxisAlignItems = 'CENTER';
  var left = al(b, { name: 'Words', dir: 'V', gap: 16, w: leftW }, ctx);
  var right = al(b, { name: 'Controls', dir: 'V', gap: 18, w: W - PX * 2 - leftW - 80 }, ctx);
  para(left, 'Add a share link', leftW, { size: 36, weight: 'xbold', lineHeight: 44 }, ctx).name = 'Title';
  para(left, 'Copy the calendar’s share link from its own app or website. openCal keeps it private and never shows it again.', leftW, { size: 17, token: 'theme/muted', lineHeight: 26 }, ctx);
  var h = al(left, { name: 'Hint', dir: 'H', gap: 10, align: 'CENTER' }, ctx);
  icon(h, 'private', 20, 'theme/muted', ctx);
  txt(h, 'Only shows events. It can’t change them.', { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);

  field(right, 'Name', warn ? 'Formula 1' : 'Soccer club', false, ctx);
  var linkField = field(right, 'Share link', warn ? 'https://calendar.google.com/calendar/ical/…/public/basic.ics' : 'https://calendar.proton.me/api/calendar/v1/url/', true, ctx);
  if (warn) {
    var wl = al(linkField, { name: 'Warning', dir: 'H', gap: 8, align: 'MIN' }, ctx);
    stretch(wl);
    icon(wl, 'problem', 18, 'theme/error', ctx);
    para(wl, 'This is Google’s public address. It only works if the calendar is public. Use Secret address in iCal format, or the link you subscribed with.', W - PX * 2 - 430 - 80 - 26, { size: 14, weight: 'bold', token: 'theme/error', lineHeight: 20 }, ctx);
  }
  var who = al(right, { name: 'Whose calendar', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(who);
  var whoL = al(who, { name: 'Actions', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  txt(whoL, 'Whose calendar', { size: 14, weight: 'xbold', token: 'theme/muted' }, ctx);
  personPicker(whoL, 'Alex', ctx);
  button(who, 'Add calendar', 'primary', ctx);
  keyboard(f, ctx);
  retheme(f, ctx);
  return f;
}

// ---------- Device ----------
//
// Everything about this wall: its Wi-Fi, clock and place first, then how the calendar looks.
// Wi-Fi and Date and time open their own pages (setup.js draws them, as "Device / ..."),
// the same screens as first run with Settings as the way back.

// A row whose value opens a page: icon, value words, and Change.
function valueRow(parent, label, hintText, iconName, value, ctx) {
  var r = settingRow(parent, label, hintText, ctx, ROW_H);
  var v = al(r, { name: 'Value', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  icon(v, iconName, 22, 'theme/muted', ctx);
  txt(v, value, { size: 17, weight: 'bold' }, ctx);
  button(v, 'Change', 'secondary', ctx);
  return r;
}

var ROW_H = 102;

function deviceFrame(name, ctx) {
  var f = screen(name, ctx, 20);
  settingsBar(f, 'Device', ctx);
  var p = al(f, { name: 'Device', dir: 'V', gap: 0, w: W - PX * 2, fill: 'theme/surface', radius: 20 }, ctx);
  p.paddingLeft = p.paddingRight = 32;
  p.paddingTop = p.paddingBottom = 4;

  valueRow(p, 'Wi-Fi', 'Connected. Calendars need it to stay up to date.', 'wifi', 'Park home', ctx);
  divider(p, ctx);
  valueRow(p, 'Date and time', 'Set from the internet.', 'time', '9:41 AM, Pacific Time', ctx);
  divider(p, ctx);
  valueRow(p, 'Location', 'Set automatically from your internet address. It sets the time zone and sunset.', 'place', 'Portland, Oregon', ctx);
  divider(p, ctx);
  segmented(settingRow(p, 'Theme', 'Auto turns dark at sunset (4:29 PM today) and light at sunrise.', ctx, ROW_H), ['Auto', 'Light', 'Dark'], 'Auto', ctx);
  divider(p, ctx);
  segmented(settingRow(p, 'Week starts on', 'For the week and month views.', ctx, ROW_H), ['Sunday', 'Monday'], 'Sunday', ctx);
  divider(p, ctx);
  segmented(settingRow(p, 'Check calendars every', 'Sync now on the top bar checks them right away.', ctx, ROW_H), ['1 min', '5 min', '15 min', '30 min', '1 hour'], '5 min', ctx);
  retheme(f, ctx);
  return f;
}

// ---------- add a calendar ----------
//
// Add calendar on People and calendars opens this, for the person on screen. Every way in that
// first run has, so accounts, share links and files can be added at any time.

function addChoice(parent, iconName, title, note, first, ctx) {
  var r = al(parent, { name: title, dir: 'H', gap: 18, px: 20, py: 18, radius: 20, fill: 'theme/surface', align: 'CENTER' }, ctx);
  stretch(r);
  var ic = al(r, { name: 'Icon', dir: 'H', w: 56, h: 56, radius: 28, fill: first ? 'theme/accent' : 'theme/raised', align: 'CENTER', justify: 'CENTER' }, ctx);
  icon(ic, iconName, 26, first ? 'theme/onAccent' : null, ctx);
  var words = al(r, { name: 'Words', dir: 'V', gap: 4 }, ctx);
  words.layoutSizingHorizontal = 'FILL';
  txt(words, title, { size: 20, weight: 'xbold' }, ctx);
  clip(txt(words, note, { size: 15, weight: 'bold', token: 'theme/muted' }, ctx), 2);
  icon(r, 'forward', 24, 'theme/muted', ctx);
  return r;
}

function addCalendarFrame(name, ctx) {
  var f = screen(name, ctx, 0);
  var t = al(f, { name: 'Top bar', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(t);
  var l = al(t, { name: 'Back and title', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  iconButton(l, 'back', 'Back', ctx);
  txt(l, 'Settings', { size: 18, weight: 'xbold', token: 'theme/muted' }, ctx);
  iconButton(t, 'close', 'Close', ctx);

  var leftW = 430;
  var b = al(f, { name: 'Body', dir: 'H', gap: 80, w: W - PX * 2, h: H - PY * 2 - 52 }, ctx);
  b.counterAxisAlignItems = 'CENTER';
  var left = al(b, { name: 'Words', dir: 'V', gap: 16, w: leftW }, ctx);
  para(left, 'Add a calendar for Alex', leftW, { size: 36, weight: 'xbold', lineHeight: 44 }, ctx).name = 'Title';
  para(left, 'Sign in to another account, add a share link, or bring in a file from a USB stick. Its events show in Alex’s color.', leftW, { size: 17, token: 'theme/muted', lineHeight: 26 }, ctx);
  var list = al(b, { name: 'Choices', dir: 'V', gap: 12, w: W - PX * 2 - leftW - 80 }, ctx);
  addChoice(list, 'private', 'Sign in to an account', 'Proton, Google, Outlook or iCloud. See and edit your events.', true, ctx);
  addChoice(list, 'share link', 'Paste a share link', 'Show a calendar from Proton, Google or another app. Read only.', false, ctx);
  addChoice(list, 'list', 'Import from a USB stick', 'Copy events from a calendar file on a USB stick.', false, ctx);
  retheme(f, ctx);
  return f;
}

// ---------- Sync now states ----------

function syncButtonFrame(name, ctx) {
  var f = screen(name, ctx, 20);
  txt(f, 'Sync now, on the settings top bar', { size: 22, weight: 'xbold' }, ctx);
  SYNC_STATES.forEach(function (sync) {
    var g = al(f, { name: 'State: ' + sync.key, dir: 'V', gap: 12, fill: 'theme/surface', radius: 20 }, ctx);
    stretch(g);
    g.primaryAxisSizingMode = 'AUTO';
    g.paddingLeft = g.paddingRight = g.paddingTop = g.paddingBottom = 24;
    txt(g, sync.caption, { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
    settingsBar(g, 'People and calendars', ctx, sync);
  });
  retheme(f, ctx);
  return f;
}

// ---------- switch motion ----------
//
// Every pill switch moves like the view switch: the thumb (the raised piece behind the chosen
// word) stretches toward the new choice, its front edge getting there first, then the back edge
// catches up. Only the thumb moves; nothing else on the screen slides.

// A switch with the chosen look on one "Thumb" layer behind the words, drawn from x across width.
function thumbSwitch(parent, items, selected, thumb, ctx) {
  var f = segmented(parent, items, null, ctx);
  f.children.forEach(function (s) {
    var t = s.findOne(function (n) { return n.type === 'TEXT'; });
    t.fills = solid(s.name === selected ? 'theme/text' : 'theme/muted', ctx);
  });
  var first = f.children[0];
  var r = figma.createRectangle();
  r.name = 'Thumb';
  fill(r, 'theme/surface', ctx);
  r.effects = SWITCH_SHADOW;
  r.cornerRadius = 22;
  f.insertChild(0, r);
  r.layoutPositioning = 'ABSOLUTE';
  r.resize(thumb[1], first.height);
  r.x = thumb[0];
  r.y = first.y;
  return f;
}

// The three steps of one move: on the old choice, stretched across to the new one, settled.
function switchSteps(parent, title, items, from, to, ctx) {
  var g = al(parent, { name: title, dir: 'V', gap: 16, fill: 'theme/surface', radius: 20 }, ctx);
  stretch(g);
  g.primaryAxisSizingMode = 'AUTO';
  g.paddingLeft = g.paddingRight = g.paddingTop = g.paddingBottom = 24;
  txt(g, title, { size: 17, weight: 'xbold' }, ctx);
  var row = al(g, { name: 'Steps', dir: 'H', gap: 40, align: 'MIN' }, ctx);
  [['1 Tap ' + to, 'on'], ['2 Stretch, 120 ms', 'stretch'], ['3 Settle, 180 ms', 'off']].forEach(function (s) {
    var cell = al(row, { name: s[0], dir: 'V', gap: 10 }, ctx);
    txt(cell, s[0], { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
    var probe = segmented(cell, items, null, ctx);
    var a = probe.findOne(function (n) { return n.name === from; });
    var b = probe.findOne(function (n) { return n.name === to; });
    var left = Math.min(a.x, b.x);
    var right = Math.max(a.x + a.width, b.x + b.width);
    var thumb = s[1] === 'on' ? [a.x, a.width] : s[1] === 'stretch' ? [left, right - left] : [b.x, b.width];
    probe.remove();
    thumbSwitch(cell, items, s[1] === 'off' ? to : from, thumb, ctx);
  });
}

function switchMotionFrame(name, ctx) {
  var f = screen(name, ctx, 20);
  txt(f, 'Switch motion, every pill switch', { size: 22, weight: 'xbold' }, ctx);
  para(f, 'Tapping a choice stretches the thumb toward it like the view switch: the front edge gets there first, the back edge catches up, 300 ms in all. Only the thumb moves. With reduced motion it jumps.', W - 2 * PX, { size: 15, token: 'theme/muted' }, ctx);
  switchSteps(f, 'Settings tabs, back to People and calendars', ['People and calendars', 'Device'], 'Device', 'People and calendars', ctx);
  switchSteps(f, 'Theme, Auto to Dark', ['Auto', 'Light', 'Dark'], 'Auto', 'Dark', ctx);
  switchSteps(f, 'Week starts on, Sunday to Monday', ['Sunday', 'Monday'], 'Sunday', 'Monday', ctx);
  retheme(f, ctx);
  return f;
}

// ---------- tab slide ----------
//
// Switching tabs slides the panel under the top bar like the main views: Device is the later
// tab, so going to it pushes People and calendars out to the left and Device follows in from
// the right. The top bar stays put and the tab thumb stretches across at the same time.

// A screen drawn by `build`, taken off the page and shrunk into a cell of the board.
function mini(cell, build, ctx) {
  var s = build(ctx);
  cell.appendChild(s);
  s.rescale(0.55);
  return s;
}

// The tabs halfway: both panels share the space under the top bar, People leaving, Device coming.
function halfwayFrame(name, ctx) {
  var f = screen(name, ctx, 20);
  var bar = settingsBar(f, 'People and calendars', ctx);
  var l = bar.findOne(function (n) { return n.name === 'Back, title and tabs'; });
  var old = l.findOne(function (n) { return n.name === 'Switch'; });
  var a = old.children[0], b = old.children[1];
  var thumb = [a.x, b.x + b.width - a.x];
  old.remove();
  thumbSwitch(l, ['People and calendars', 'Device'], 'People and calendars', thumb, ctx);

  var room = W - PX * 2;
  var clip = al(f, { name: 'Panels', dir: 'H', w: room, h: BODY_H }, ctx);
  clip.clipsContent = true;
  var people = peopleFrame(name + ' people', ctx);
  var display = deviceFrame(name + ' device', ctx);
  var part = function (frame, layer) { return frame.children.filter(function (n) { return n.name === layer; })[0]; };
  [[part(people, 'Body'), -room / 2], [part(display, 'Device'), room / 2]].forEach(function (p) {
    clip.appendChild(p[0]);
    p[0].layoutPositioning = 'ABSOLUTE';
    p[0].x = p[1];
    p[0].y = 0;
  });
  people.remove();
  display.remove();
  return f;
}

function tabSlideFrame(name, ctx) {
  removeNode(name);
  var f = al(null, { name: name, dir: 'V', gap: 24, w: W, fill: 'theme/background' }, ctx);
  f.paddingLeft = f.paddingRight = PX;
  f.paddingTop = f.paddingBottom = PY;
  f.primaryAxisSizingMode = 'AUTO';
  figma.currentPage.appendChild(f);
  setMode(f, ctx);
  txt(f, 'Tab slide, People and calendars to Device', { size: 22, weight: 'xbold' }, ctx);
  para(f, 'Device is the later tab, so the panel under the top bar slides out to the left and Device follows in from the right, 300 ms, ease-out, like Day, Week and Month. The back button, title, tabs and Sync now stay put while the thumb stretches across. Going back runs it the other way. With reduced motion the panels fade.', W - 2 * PX, { size: 15, token: 'theme/muted' }, ctx);
  [['1 Tap Device', 'People and calendars is showing.', function (c) { return peopleFrame(name + ' step 1', c); }],
    ['2 Halfway', 'People and calendars leaves to the left and Device follows it in. The thumb stretches across both tabs.', function (c) { return halfwayFrame(name + ' step 2', c); }],
    ['3 Settled, 300 ms', 'Device has arrived. Nothing above the panel moved.', function (c) { return deviceFrame(name + ' step 3', c); }]].forEach(function (s) {
    var row = al(f, { name: s[0], dir: 'H', gap: 32, align: 'MIN' }, ctx);
    var words = al(row, { name: 'Words', dir: 'V', gap: 8, w: W - 2 * PX - 32 - Math.round(W * 0.55) }, ctx);
    txt(words, s[0], { size: 17, weight: 'xbold' }, ctx);
    para(words, s[1], W - 2 * PX - 32 - Math.round(W * 0.55), { size: 15, token: 'theme/muted' }, ctx);
    var m = mini(row, s[2], ctx);
    m.name = s[0];
    m.cornerRadius = 12;
  });
  retheme(f, ctx);
  return f;
}

// ---------- run ----------

await start();
removePrefix('Settings /');

var PL = 'Settings / 1 people and calendars, light';
var PD = 'Settings / 1 people and calendars, dark';
var steps = [
  ['people', function (n, c) { return peopleFrame(n, c); }, PL, PD],
  ['calendar-proton', function (n, c, base) { return calendarSheet(n, base, 'proton', c); }],
  ['calendar-share-link', function (n, c, base) { return calendarSheet(n, base, 'link', c); }],
  ['edit-person', function (n, c, base) { return personSheet(n, base, c); }],
  ['add-share-link', function (n, c) { return addLinkFrame(n, c); }],
  ['device', function (n, c) { return deviceFrame(n, c); }],
  ['reconnect-needed', function (n, c) { return peopleFrame(n, c, true); }],
  ['sync-button', function (n, c) { return syncButtonFrame(n, c); }],
  ['switch-motion', function (n, c) { return switchMotionFrame(n, c); }],
  ['tab-slide', function (n, c) { return tabSlideFrame(n, c); }],
  ['add-calendar', function (n, c) { return addCalendarFrame(n, c); }],
  ['add-share-link-google-public', function (n, c) { return addLinkFrame(n, c, true); }],
  ['calendar-google-not-public', function (n, c, base) { return calendarSheet(n, base, 'google-public', c); }]
];
var frames = [];
var outs = [];
steps.forEach(function (s, i) {
  var label = 'Settings / ' + (i + 1) + ' ' + s[0].replace(/-/g, ' ');
  var l = s[1](i === 0 ? PL : label + ', light', LIGHT_CTX, PL);
  var d = s[1](i === 0 ? PD : label + ', dark', DARK_CTX, PD);
  frames.push(l, d);
  outs.push([l, 'settings-' + s[0] + '-light.png'], [d, 'settings-' + s[0] + '-dark.png']);
});
var saved = await exportAll(outs);
var layout = await organize();
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved, layout: layout };
