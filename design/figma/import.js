// openCal import a calendar file: every step on the wall, at 1280 x 800 in light and dark.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js import.js --out out --file openCal
//
// The file comes from a USB stick plugged into the device, since the wall has no file browser.
//   plug in -> pick a file -> name it and say whose it is -> the week view
//                                   \-> can't read it: back to the list with the file marked
// The import itself is POST /api/sources/import (docs/api.md): at most 10 MB, and it must parse.
// A file is a copy, so it only changes when a newer one is imported (FR-7).
// Same layout as sign-in: top bar, words on the left, the thing to touch on the right.

var LEFT_W = 430;
var BODY_GAP = 80;
var RIGHT_W = W - PX * 2 - LEFT_W - BODY_GAP;
var KB_H = 286;

// name, saved, size, state: '' can be imported, 'big' over 10 MB, 'error' couldn't be read
var FILES = [
  ['family-calendar.ics', 'Saved Nov 28', '42 KB', ''],
  ['school-events.ics', 'Saved Nov 12', '18 KB', ''],
  ['leo-soccer.ics', 'Saved Oct 3', '6 KB', ''],
  ['old-work-calendar.ics', 'Saved Mar 14', '14 MB', 'big']
];

// ---------- pieces ----------

function topBar(parent, ctx) {
  var t = al(parent, { name: 'Top bar', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(t);
  var l = al(t, { name: 'Back and title', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  iconButton(l, 'back', 'Back', ctx);
  txt(l, 'Add a calendar', { size: 18, weight: 'xbold', token: 'theme/muted' }, ctx);
  var chip = al(l, { name: 'Source chip', dir: 'H', px: 12, h: 30, radius: 8, fill: 'theme/raised', align: 'CENTER' }, ctx);
  chip.counterAxisSizingMode = 'FIXED';
  txt(chip, 'File', { size: 13, weight: 'xbold' }, ctx);
  iconButton(t, 'close', 'Close', ctx);
  return t;
}

function stepFrame(name, ctx) {
  var f = screen(name, ctx, 0);
  topBar(f, ctx);
  return f;
}

function body(parent, height, ctx) {
  var b = al(parent, { name: 'Body', dir: 'H', gap: BODY_GAP, w: W - PX * 2, h: height }, ctx);
  b.counterAxisAlignItems = 'CENTER';
  var left = al(b, { name: 'Words', dir: 'V', gap: 16, w: LEFT_W }, ctx);
  var right = al(b, { name: 'Controls', dir: 'V', gap: 16, w: RIGHT_W }, ctx);
  return { left: left, right: right };
}

function words(parent, title, text, ctx) {
  para(parent, title, LEFT_W, { size: 36, weight: 'xbold', lineHeight: 44 }, ctx).name = 'Title';
  para(parent, text, LEFT_W, { size: 17, token: 'theme/muted', lineHeight: 26 }, ctx);
}

function hint(parent, iconName, text, token, ctx) {
  var r = al(parent, { name: 'Hint', dir: 'H', gap: 10, align: 'CENTER' }, ctx);
  icon(r, iconName, 20, token, ctx);
  txt(r, text, { size: 15, weight: 'bold', token: token }, ctx);
  return r;
}

// A USB stick drawn from plain shapes: the body in accent, the metal end in line.
function usbStick(parent, ctx) {
  var g = al(parent, { name: 'USB stick', dir: 'H', gap: 0, align: 'CENTER' }, ctx);
  var stick = al(g, { name: 'Body', dir: 'H', w: 150, h: 72, radius: 16, fill: 'theme/accent', align: 'CENTER', justify: 'CENTER' }, ctx);
  var light = al(stick, { name: 'Label', dir: 'H', w: 54, h: 8, radius: 4, fill: 'theme/onAccent' }, ctx);
  light.opacity = 0.5;
  var end = al(g, { name: 'Plug', dir: 'V', gap: 10, px: 12, w: 58, h: 48, fill: 'theme/line', align: 'MIN', justify: 'CENTER' }, ctx);
  end.topRightRadius = end.bottomRightRadius = 6;
  al(end, { name: 'Hole', dir: 'H', w: 12, h: 8, radius: 2, fill: 'theme/muted' }, ctx);
  al(end, { name: 'Hole', dir: 'H', w: 12, h: 8, radius: 2, fill: 'theme/muted' }, ctx);
  return g;
}

// A file on the stick. state: '' tap to import, 'big' too large, 'error' couldn't be read.
function fileRow(parent, f, state, ctx) {
  var off = state === 'big';
  var r = al(parent, { name: f[0], dir: 'H', gap: 18, px: 24, h: 88, radius: 20, fill: 'theme/surface', align: 'CENTER' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  if (state === 'error') {
    stroke(r, 'theme/error', ctx, 2);
    r.strokeAlign = 'INSIDE';
    r.strokesIncludedInLayout = false; // so the outline doesn't push the words over
  }
  var ic = al(r, { name: 'File', dir: 'H', w: 48, h: 48, radius: 24, fill: 'theme/raised', align: 'CENTER', justify: 'CENTER' }, ctx);
  icon(ic, 'list', 22, 'theme/text', ctx);
  var w = al(r, { name: 'Words', dir: 'V', gap: 4 }, ctx);
  w.layoutGrow = 1;
  txt(w, f[0], { size: 20, weight: 'xbold' }, ctx);
  var meta = al(w, { name: 'About', dir: 'H', gap: 8, align: 'CENTER' }, ctx);
  if (state === 'error') {
    circle(meta, 10, 'theme/error', ctx);
    txt(meta, 'Can’t read this file', { size: 15, weight: 'bold' }, ctx);
  } else if (off) {
    txt(meta, f[2] + '. Files can be up to 10 MB.', { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
  } else {
    var a = txt(meta, f[1], { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
    space(meta, 6, 1);
    txt(meta, f[2], { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
    a.name = 'Saved';
  }
  if (off) { w.opacity = 0.45; ic.opacity = 0.45; }
  else icon(r, 'forward', 24, 'theme/muted', ctx);
  return r;
}

function fileList(parent, errorName, ctx) {
  var list = al(parent, { name: 'Files on the stick', dir: 'V', gap: 12 }, ctx);
  list.layoutAlign = 'STRETCH';
  FILES.forEach(function (f) { fileRow(list, f, f[0] === errorName ? 'error' : f[3], ctx); });
  return list;
}

function field(parent, label, value, ctx) {
  var g = al(parent, { name: label, dir: 'V', gap: 8 }, ctx);
  g.layoutAlign = 'STRETCH';
  txt(g, label, { size: 14, weight: 'xbold', token: 'theme/muted' }, ctx);
  var input = al(g, { name: 'Input', dir: 'H', gap: 2, px: 18, h: 60, radius: 14, align: 'CENTER', fill: 'theme/surface' }, ctx);
  stretch(input);
  input.counterAxisSizingMode = 'FIXED';
  stroke(input, 'theme/accent', ctx, 2);
  input.strokeAlign = 'INSIDE';
  txt(input, value, { size: 18, weight: 'bold' }, ctx);
  var caret = figma.createRectangle();
  caret.name = 'Caret';
  caret.resize(2, 26);
  fill(caret, 'theme/accent', ctx);
  input.appendChild(caret);
  return g;
}

function personPicker(parent, chosen, ctx) {
  var r = al(parent, { name: 'Person', dir: 'H', gap: 4, align: 'CENTER' }, ctx);
  HOUSEHOLD.forEach(function (p) {
    var holder = bubble(r, p[0], 36, true, ctx);
    if (p[0] !== chosen) { holder.strokes = []; holder.fills = []; holder.opacity = 0.35; }
  });
  return r;
}

// openCal's own keyboard, the same one as adding a share link.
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
    [['123', wide], ['Paste', wide], ['Space', inner - 3 * wide - k - 4 * 8], ['.'], ['Done', wide, true]]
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

// ---------- steps ----------

// No stick yet. The screen moves on by itself when one with calendar files is plugged in.
function plugInFrame(name, ctx) {
  var f = stepFrame(name, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, 'Import a calendar file', 'Export the calendar as a file from its app or website, save it on a USB stick, and plug the stick into this screen.', ctx);
  space(b.left, 1, 4);
  hint(b.left, 'private', 'openCal copies the file and never changes the stick.', 'theme/muted', ctx);
  var p = al(b.right, { name: 'Waiting', dir: 'V', gap: 12, h: 380, fill: 'theme/surface', radius: 20, align: 'CENTER', justify: 'CENTER' }, ctx);
  p.layoutAlign = 'STRETCH';
  usbStick(p, ctx);
  space(p, 1, 20);
  txt(p, 'Waiting for a USB stick', { size: 22, weight: 'xbold' }, ctx);
  txt(p, 'This screen moves on by itself once one is plugged in.', { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
  retheme(f, ctx);
  return f;
}

function pickFrame(name, ctx, errorName) {
  var f = stepFrame(name, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  if (errorName) {
    words(b.left, 'openCal can’t read this file', errorName + ' isn’t a calendar file, or it’s damaged. Export the calendar again from its app, or choose another file.', ctx);
    space(b.left, 1, 4);
    hint(b.left, 'problem', 'Nothing was added.', 'theme/text', ctx);
  } else {
    words(b.left, 'Choose a file', 'Found 4 calendar files on the USB stick. Tap one to import it.', ctx);
    space(b.left, 1, 4);
    hint(b.left, 'sync', 'A file is a copy. Import a newer one to update it.', 'theme/muted', ctx);
  }
  fileList(b.right, errorName, ctx);
  retheme(f, ctx);
  return f;
}

// The name starts as the file name in words. The keyboard is up because Name has focus.
function nameFrame(name, ctx) {
  var f = stepFrame(name, ctx);
  var b = body(f, H - PY - 52 - KB_H, ctx);
  words(b.left, 'Name this calendar', 'Tap a person to say whose calendar it is. Their color goes on every event from it.', ctx);
  var sum = al(b.right, { name: 'File', dir: 'H', gap: 14, px: 18, h: 72, radius: 16, fill: 'theme/surface', align: 'CENTER' }, ctx);
  stretch(sum);
  sum.counterAxisSizingMode = 'FIXED';
  var ic = al(sum, { name: 'File icon', dir: 'H', w: 40, h: 40, radius: 20, fill: 'theme/raised', align: 'CENTER', justify: 'CENTER' }, ctx);
  icon(ic, 'list', 20, 'theme/text', ctx);
  var w = al(sum, { name: 'Words', dir: 'V', gap: 2 }, ctx);
  w.layoutGrow = 1;
  txt(w, 'school-events.ics', { size: 17, weight: 'xbold' }, ctx);
  txt(w, '46 events, from Sep 2 to Jun 12', { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  field(b.right, 'Name', 'School events', ctx);
  var who = al(b.right, { name: 'Whose calendar', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(who);
  var whoL = al(who, { name: 'Person', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  txt(whoL, 'Whose calendar', { size: 14, weight: 'xbold', token: 'theme/muted' }, ctx);
  personPicker(whoL, 'Leo', ctx);
  button(who, 'Import calendar', 'primary', ctx);
  keyboard(f, ctx);
  retheme(f, ctx);
  return f;
}

// ---------- run ----------

await start();
figma.currentPage.children.filter(function (n) { return n.name.indexOf('Import /') === 0; }).forEach(function (n) { n.remove(); });

var steps = [
  ['plug-in', plugInFrame],
  ['pick-file', pickFrame, ''],
  ['name', nameFrame],
  ['cant-read', pickFrame, 'school-events.ics']
];
var frames = [];
var outs = [];
steps.forEach(function (s, i) {
  var label = 'Import / ' + (i + 1) + ' ' + s[0].replace(/-/g, ' ');
  var l = s[1](label + ', light', LIGHT_CTX, s[2]);
  var d = s[1](label + ', dark', DARK_CTX, s[2]);
  frames.push(l, d);
  outs.push([l, 'import-' + s[0] + '-light.png'], [d, 'import-' + s[0] + '-dark.png']);
});
place(frames, bottomOfOthers('Import /'));
var saved = await exportAll(outs);
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved };
