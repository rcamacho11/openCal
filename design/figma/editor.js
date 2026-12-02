// openCal event editor and on-screen keyboard, at 1280 x 800 in light and dark.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js editor.js --out out --file openCal
//
// Run foundations.js and week.js first: the delete confirm sits over a copy of the week view.
// The editor writes through POST, PATCH and DELETE /api/events (docs/api.md). Only writable
// calendars are offered (FR-16). Proton takes only `series` for repeating events for now, so
// "Only this one" shows but can't be picked. If a save fails, the editor stays open with the
// changes and a plain message, and nothing changes on the calendar (docs/frontend.md, Editing).
//
// Frames: new event (keyboard up), edit event, pick a time, save a repeating event,
// delete confirm, save failed, and a board with the three keyboard layers.

var KB_H = 286;
var LEFT_W = 690;
var COL_GAP = 44;
var RIGHT_W = W - PX * 2 - LEFT_W - COL_GAP;
var SHEET_W = 720;

// Calendars with editing turned on. Read-only ones never show here.
var WRITABLE = [['Leo’s activities', 'Leo'], ['Family', 'Family'], ['Alex’s calendar', 'Alex']];

var EDIT = {
  title: 'Soccer practice', calendar: 'Leo’s activities', allDay: false,
  start: ['Tue, Dec 1', '3:30 PM'], end: ['Tue, Dec 1', '5:00 PM'], length: '1 hr 30 min',
  place: 'Riverside Park',
  notes: 'Bring shin guards and a water bottle. Pick up is at the north gate.',
  repeat: 'Repeats every Tuesday and Wednesday'
};
var NEW = {
  title: 'Pizza ni', calendar: 'Family', allDay: false,
  start: ['Tue, Dec 1', '6:00 PM'], end: ['Tue, Dec 1', '7:00 PM'], length: '1 hr',
  place: '', notes: '', repeat: ''
};

// ---------- pieces ----------

function topBar(parent, title, ctx) {
  var t = al(parent, { name: 'Top bar', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(t);
  var l = al(t, { name: 'Close and title', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  iconButton(l, 'close', 'Close without saving', ctx);
  txt(l, title, { size: 18, weight: 'xbold', token: 'theme/muted' }, ctx);
  button(t, 'Save', 'primary', ctx, 'done');
  return t;
}

function label(parent, str, ctx) {
  return txt(parent, str, { size: 14, weight: 'xbold', token: 'theme/muted' }, ctx);
}

function caret(parent, h, ctx) {
  var c = figma.createRectangle();
  c.name = 'Caret';
  c.resize(2, h);
  fill(c, 'theme/accent', ctx);
  parent.appendChild(c);
  return c;
}

// A text field. o: focus, placeholder, iconName, big (the title), plain (regular weight), h (taller notes).
function field(parent, name, value, o, ctx) {
  var g = al(parent, { name: name, dir: 'V', gap: 8 }, ctx);
  g.layoutAlign = 'STRETCH';
  label(g, name, ctx);
  var h = o.h || 60;
  var input = al(g, { name: 'Input', dir: 'H', gap: 12, px: 18, h: h, radius: 14, align: h > 60 ? 'MIN' : 'CENTER', fill: o.focus ? 'theme/surface' : 'theme/raised' }, ctx);
  stretch(input);
  input.counterAxisSizingMode = 'FIXED';
  if (h > 60) input.paddingTop = input.paddingBottom = 16;
  if (o.focus) { stroke(input, 'theme/accent', ctx, 2); input.strokeAlign = 'INSIDE'; }
  if (o.iconName) icon(input, o.iconName, 22, 'theme/muted', ctx);
  var line = al(input, { name: 'Text', dir: 'H', gap: 1, align: 'CENTER' }, ctx);
  line.layoutGrow = 1;
  var size = o.big ? 22 : 18;
  if (value) {
    var t = txt(line, value, { size: size, weight: o.big ? 'xbold' : (o.plain ? 'regular' : 'bold') }, ctx);
    if (h > 60) {
      t.textAutoResize = 'HEIGHT';
      t.layoutGrow = 1;
      t.lineHeight = { unit: 'PIXELS', value: 26 };
    }
  }
  if (o.focus) caret(line, size + 8, ctx);
  if (!value) txt(line, o.placeholder || '', { size: size, weight: 'bold', token: 'theme/muted' }, ctx);
  return g;
}

function toggle(parent, on, ctx) {
  var t = al(parent, { name: on ? 'Switch on' : 'Switch off', dir: 'H', px: 4, w: 60, h: 36, radius: 18, align: 'CENTER', justify: on ? 'MAX' : 'MIN', fill: on ? 'theme/accent' : 'theme/line' }, ctx);
  circle(t, 28, 'theme/surface', ctx);
  return t;
}

function check(parent, on, ctx) {
  var c = al(parent, { name: on ? 'Chosen' : 'Not chosen', dir: 'H', w: 32, h: 32, radius: 16, align: 'CENTER', justify: 'CENTER', fill: on ? 'theme/accent' : 'theme/surface' }, ctx);
  if (on) icon(c, 'done', 20, 'theme/onAccent', ctx);
  else { stroke(c, 'theme/muted', ctx, 2); c.strokeAlign = 'INSIDE'; }
  return c;
}

// Only writable calendars, each with its person's bubble. The chosen one has an accent ring.
function calendarPicker(parent, chosen, ctx) {
  var g = al(parent, { name: 'Calendar', dir: 'V', gap: 8 }, ctx);
  g.layoutAlign = 'STRETCH';
  label(g, 'Calendar', ctx);
  var r = al(g, { name: 'Writable calendars', dir: 'H', gap: 10, align: 'CENTER' }, ctx);
  WRITABLE.forEach(function (c) {
    var on = c[0] === chosen;
    var chip = al(r, { name: c[0], dir: 'H', gap: 10, px: 10, h: 60, radius: 999, align: 'CENTER', fill: on ? 'theme/surface' : 'theme/raised' }, ctx);
    chip.counterAxisSizingMode = 'FIXED';
    chip.paddingRight = 20;
    if (on) { stroke(chip, 'theme/accent', ctx, 2); chip.strokeAlign = 'INSIDE'; }
    bubble(chip, c[1], 36, false, ctx);
    txt(chip, c[0], { size: 16, weight: on ? 'xbold' : 'bold' }, ctx);
  });
  return g;
}

function allDayRow(parent, on, ctx) {
  var r = al(parent, { name: 'All day', dir: 'H', gap: 12, px: 18, h: 60, radius: 14, align: 'CENTER', justify: 'SPACE_BETWEEN', fill: 'theme/raised' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  txt(r, 'All day', { size: 18, weight: 'bold' }, ctx);
  toggle(r, on, ctx);
  return r;
}

// Starts or Ends: a day button and a time button. picking: 'day' or 'time' gets the accent ring.
function whenRow(parent, name, when, picking, note, ctx) {
  var g = al(parent, { name: name, dir: 'V', gap: 8 }, ctx);
  g.layoutAlign = 'STRETCH';
  var head = al(g, { name: 'Label', dir: 'H', gap: 8, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(head);
  label(head, name, ctx);
  if (note) txt(head, note, { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  var r = al(g, { name: 'Day and time', dir: 'H', gap: 10 }, ctx);
  stretch(r);
  [['day', when[0], 'today'], ['time', when[1], 'time']].forEach(function (p, i) {
    var on = picking === p[0];
    var b = al(r, { name: p[0], dir: 'H', gap: 10, px: 16, h: 60, radius: 14, align: 'CENTER', fill: on ? 'theme/surface' : 'theme/raised' }, ctx);
    b.counterAxisSizingMode = 'FIXED';
    b.layoutGrow = 1;
    if (on) { stroke(b, 'theme/accent', ctx, 2); b.strokeAlign = 'INSIDE'; }
    icon(b, p[2], 22, 'theme/muted', ctx);
    txt(b, p[1], { size: 18, weight: 'bold' }, ctx);
  });
  return g;
}

function repeatLine(parent, text, ctx) {
  var r = al(parent, { name: 'Repeat', dir: 'H', gap: 12, align: 'MIN' }, ctx);
  stretch(r);
  icon(r, 'repeat', 22, 'theme/muted', ctx);
  var w = al(r, { name: 'Words', dir: 'V', gap: 2 }, ctx);
  w.layoutGrow = 1;
  para(w, text, RIGHT_W - 40, { size: 16, weight: 'bold', lineHeight: 22 }, ctx);
  para(w, 'To change how it repeats, use Proton.', RIGHT_W - 40, { size: 14, weight: 'bold', token: 'theme/muted', lineHeight: 20 }, ctx);
  return r;
}

// A plain message at the top of the form. No colored border: the icon carries the color, the words carry the meaning.
function saveFailed(parent, ctx) {
  var m = al(parent, { name: 'Save failed', dir: 'H', gap: 14, px: 18, py: 14, radius: 14, align: 'CENTER', fill: 'theme/surface' }, ctx);
  stretch(m);
  icon(m, 'problem', 24, 'theme/error', ctx);
  var w = al(m, { name: 'Words', dir: 'V', gap: 2 }, ctx);
  w.layoutGrow = 1;
  txt(w, 'Couldn’t save to Proton', { size: 17, weight: 'xbold' }, ctx);
  txt(w, 'Proton didn’t answer. Your changes are still here and nothing changed on the calendar. Tap Save to try again.', { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
  return m;
}

// The form: what and where on the left, when on the right.
// focus: 'title', 'place', 'notes' or ''. picking: 'start time' etc. keys: the keyboard or picker is up.
function form(parent, ev, o, ctx) {
  var height = H - PY - 52 - 20 - (o.keys ? KB_H + 16 : PY);
  var wrap = al(parent, { name: 'Form', dir: 'V', gap: 16, w: W - PX * 2, h: height }, ctx);
  wrap.paddingTop = 20;
  if (o.failed) saveFailed(wrap, ctx);
  var b = al(wrap, { name: 'Columns', dir: 'H', gap: COL_GAP }, ctx);
  b.layoutAlign = 'STRETCH';
  b.layoutGrow = 1;
  var left = al(b, { name: 'What and where', dir: 'V', gap: o.keys ? 14 : 20, w: LEFT_W }, ctx);
  var right = al(b, { name: 'When', dir: 'V', gap: o.keys ? 14 : 20, w: RIGHT_W }, ctx);

  field(left, 'Title', ev.title, { focus: o.focus === 'title', big: true, placeholder: 'Add a title' }, ctx);
  calendarPicker(left, ev.calendar, ctx);
  field(left, 'Place', ev.place, { focus: o.focus === 'place', iconName: 'place', placeholder: 'Add a place' }, ctx);
  field(left, 'Notes', ev.notes, { focus: o.focus === 'notes', iconName: o.keys ? 'notes' : null, placeholder: 'Add notes', plain: true, h: o.keys || o.failed ? 60 : 124 }, ctx);

  allDayRow(right, ev.allDay, ctx);
  var pick = o.picking || '';
  whenRow(right, 'Starts', ev.start, pick.indexOf('start') === 0 ? pick.split(' ')[1] : '', '', ctx);
  whenRow(right, 'Ends', ev.end, pick.indexOf('end') === 0 ? pick.split(' ')[1] : '', ev.length, ctx);
  if (ev.repeat && !o.keys) repeatLine(right, ev.repeat, ctx);
  return wrap;
}

// ---------- keyboard ----------

// The three layers share one shape: four rows of 54 px keys, the action key bottom right.
// action: 'Next' moves to the next field, 'Done' closes the keyboard.
function keyRows(layer, action, inner) {
  var k = (inner - 9 * 8) / 10;
  var wide = (inner - 7 * k - 8 * 8) / 2;
  var bottomSpace = inner - 2 * wide - 2 * k - 4 * 8;
  function keys(s) { return s.split(' ').map(function (c) { return [c]; }); }
  var rows;
  if (layer === 'letters') {
    rows = [keys('q w e r t y u i o p'), keys('a s d f g h j k l'),
      [['Shift', wide]].concat(keys('z x c v b n m'), [['Delete', wide]]),
      [['123', wide], [','], ['Space', bottomSpace], ['.'], [action, wide, true]]];
  } else if (layer === 'numbers') {
    rows = [keys('1 2 3 4 5 6 7 8 9 0'), keys('- / : ; ( ) $ & @ "'),
      [['#+=', wide]].concat(keys('? ! ’ % + = *'), [['Delete', wide]]),
      [['ABC', wide], [','], ['Space', bottomSpace], ['.'], [action, wide, true]]];
  } else {
    rows = [keys('[ ] { } # ^ _ \\ | ~'), keys('< > € £ ¥ • ° … ¿ ¡'),
      [['123', wide]].concat(keys('§ © ® ™ ¢ ‘ “'), [['Delete', wide]]),
      [['ABC', wide], [','], ['Space', bottomSpace], ['.'], [action, wide, true]]];
  }
  return { rows: rows, k: k };
}

function keyboardPanel(layer, action, ctx) {
  var inner = W - 48;
  var kb = al(null, { name: 'Keyboard: ' + layer, dir: 'V', gap: 8, px: 24, py: 20, w: W, h: KB_H, fill: 'theme/raised' }, ctx);
  kb.topLeftRadius = kb.topRightRadius = 24;
  var spec = keyRows(layer, action, inner);
  spec.rows.forEach(function (row, i) {
    var r = al(kb, { name: 'Row ' + (i + 1), dir: 'H', gap: 8, w: inner, h: 54, justify: 'CENTER' }, ctx);
    row.forEach(function (key) {
      var accent = !!key[2];
      var word = key[0].length > 1 && key[0] !== '…';
      var c = al(r, { name: key[0], dir: 'H', gap: 8, w: key[1] || spec.k, h: 54, radius: 12, align: 'CENTER', justify: 'CENTER', fill: accent ? 'theme/accent' : (word ? 'theme/line' : 'theme/surface') }, ctx);
      if (key[0] === 'Space') return;
      txt(c, key[0], { size: word ? 16 : 22, weight: word ? 'xbold' : 'bold', token: accent ? 'theme/onAccent' : 'theme/text' }, ctx);
    });
  });
  return kb;
}

function dock(frame, panel) {
  frame.appendChild(panel);
  panel.layoutPositioning = 'ABSOLUTE';
  panel.x = 0;
  panel.y = H - KB_H;
  return panel;
}

// ---------- day and time picker ----------

// Takes the keyboard's place when Starts or Ends is tapped. One tap per choice, no typing.
function chip(parent, str, on, ctx, w) {
  var c = al(parent, { name: str, dir: 'H', h: 60, radius: 12, align: 'CENTER', justify: 'CENTER', fill: on ? 'theme/accent' : 'theme/surface' }, ctx);
  c.counterAxisSizingMode = 'FIXED';
  if (w) { c.resize(w, 60); c.primaryAxisSizingMode = 'FIXED'; } else c.layoutGrow = 1;
  txt(c, str, { size: 17, weight: on ? 'xbold' : 'bold', token: on ? 'theme/onAccent' : 'theme/text' }, ctx);
  return c;
}

function pickerPanel(ctx) {
  var inner = W - 48;
  var p = al(null, { name: 'Time picker', dir: 'V', gap: 13, px: 24, py: 20, w: W, h: KB_H, fill: 'theme/raised' }, ctx);
  p.topLeftRadius = p.topRightRadius = 24;
  function row(name) {
    var r = al(p, { name: name, dir: 'H', gap: 8, w: inner, h: 60, align: 'CENTER' }, ctx);
    var l = al(r, { name: 'Label', dir: 'H', w: 96, h: 60, align: 'CENTER' }, ctx);
    label(l, name, ctx);
    return r;
  }
  var day = row('Day');
  var back = iconButton(day, 'back', 'Earlier week', ctx);
  back.resize(60, 60); back.cornerRadius = 12; fill(back, 'theme/surface', ctx);
  [['Sun 29'], ['Mon 30'], ['Tue 1', true], ['Wed 2'], ['Thu 3'], ['Fri 4'], ['Sat 5']].forEach(function (d) { chip(day, d[0], !!d[1], ctx); });
  var fwd = iconButton(day, 'forward', 'Later week', ctx);
  fwd.resize(60, 60); fwd.cornerRadius = 12; fill(fwd, 'theme/surface', ctx);

  var hour = row('Hour');
  for (var i = 1; i <= 12; i++) chip(hour, String(i), i === 3, ctx);
  space(hour, 8, 1);
  chip(hour, 'AM', false, ctx, 72);
  chip(hour, 'PM', true, ctx, 72);

  var min = row('Minutes');
  [':00', ':15', ':30', ':45'].forEach(function (m) { chip(min, m, m === ':30', ctx); });
  space(min, 8, 1);
  var done = al(min, { name: 'Done', dir: 'H', w: 228, h: 60, radius: 12, align: 'CENTER', justify: 'CENTER', fill: 'theme/accent' }, ctx);
  txt(done, 'Done', { size: 16, weight: 'xbold', token: 'theme/onAccent' }, ctx);
  return p;
}

// ---------- sheets ----------

function dim(frame, ctx) {
  var d = figma.createRectangle();
  d.name = 'Dim (tap to cancel)';
  d.resize(W, H);
  d.fills = solid('theme/background', ctx);
  d.opacity = 0.6;
  frame.appendChild(d);
  d.layoutPositioning = 'ABSOLUTE';
  d.x = 0; d.y = 0;
}

function optionRow(parent, title, note, on, disabled, ctx) {
  var r = al(parent, { name: title, dir: 'H', gap: 16, px: 18, py: 14, radius: 14, align: 'CENTER', fill: 'theme/raised' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'AUTO';
  check(r, on, ctx);
  var w = al(r, { name: 'Words', dir: 'V', gap: 2 }, ctx);
  w.layoutGrow = 1;
  txt(w, title, { size: 17, weight: 'xbold' }, ctx);
  if (note) txt(w, note, { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  if (disabled) r.opacity = 0.4;
  return r;
}

function dangerButton(parent, str, ctx) {
  var b = al(parent, { name: 'Button: ' + str, dir: 'H', gap: 8, px: 26, h: 52, radius: 999, align: 'CENTER', fill: 'theme/error' }, ctx);
  b.counterAxisSizingMode = 'FIXED';
  icon(b, 'remove', 22, 'theme/onAccent', ctx);
  txt(b, str, { size: 16, weight: 'xbold', token: 'theme/onAccent' }, ctx);
  return b;
}

// kind: 'save' or 'delete'. Both ask which repeats, and Proton allows only every repeat for now.
function scopeSheet(kind, ctx) {
  var s = al(null, { name: kind === 'save' ? 'Save a repeating event' : 'Delete confirm', dir: 'V', gap: 18, w: SHEET_W, fill: 'theme/surface' }, ctx);
  s.paddingLeft = s.paddingRight = 32;
  s.paddingTop = 28;
  s.paddingBottom = 28;
  s.topLeftRadius = s.topRightRadius = 20;
  stroke(s, 'theme/line', ctx, 1);
  s.strokeAlign = 'INSIDE';
  s.strokeBottomWeight = 0;

  var title = kind === 'save' ? 'Save changes to Soccer practice' : 'Delete Soccer practice?';
  var text = kind === 'save'
    ? 'It repeats every Tuesday and Wednesday. Choose which ones change.'
    : 'It repeats every Tuesday and Wednesday. Choose which ones to delete. This can’t be undone here.';
  para(s, title, SHEET_W - 64, { size: 26, weight: 'xbold', lineHeight: 34 }, ctx).name = 'Title';
  para(s, text, SHEET_W - 64, { size: 16, token: 'theme/muted', lineHeight: 24 }, ctx);
  var opts = al(s, { name: 'Which events', dir: 'V', gap: 10 }, ctx);
  opts.layoutAlign = 'STRETCH';
  optionRow(opts, 'Only Tuesday, December 1', 'Proton can only ' + (kind === 'save' ? 'change' : 'delete') + ' every repeat for now.', false, true, ctx);
  optionRow(opts, 'Every repeat', 'Every Tuesday and Wednesday, past and future', true, false, ctx);

  var foot = al(s, { name: 'Actions', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  foot.paddingTop = 6;
  if (kind === 'save') button(foot, 'Save', 'primary', ctx, 'done');
  else dangerButton(foot, 'Delete', ctx);
  button(foot, 'Cancel', 'secondary', ctx);
  return s;
}

function bottomSheet(frame, sheet, ctx) {
  dim(frame, ctx);
  frame.appendChild(sheet);
  sheet.layoutPositioning = 'ABSOLUTE';
  sheet.x = (W - SHEET_W) / 2;
  sheet.y = H - sheet.height;
}

// ---------- frames ----------

function editorFrame(name, ctx, ev, o) {
  var f = screen(name, ctx, 0);
  topBar(f, ev === NEW ? 'New event' : 'Edit event', ctx);
  form(f, ev, o, ctx);
  if (o.layer) dock(f, keyboardPanel(o.layer, o.action || 'Next', ctx));
  if (o.picking) dock(f, pickerPanel(ctx));
  if (o.sheet) bottomSheet(f, scopeSheet(o.sheet, ctx), ctx);
  retheme(f, ctx);
  return f;
}

function deleteFrame(name, weekName, ctx) {
  removeNode(name);
  var week = figma.currentPage.findOne(function (n) { return n.name === weekName && n.parent === figma.currentPage; });
  if (!week) throw new Error('No frame "' + weekName + '". Run week.js first.');
  var f = week.clone();
  f.name = name;
  figma.currentPage.appendChild(f);
  var s = scopeSheet('delete', ctx);
  bottomSheet(f, s, ctx);
  retheme(s, ctx);
  return f;
}

function keyboardBoard(name, ctx) {
  removeNode(name);
  var b = al(null, { name: name, dir: 'V', gap: 20, w: W, fill: 'theme/background' }, ctx);
  b.paddingTop = 32;
  figma.currentPage.appendChild(b);
  setMode(b, ctx);
  [['letters', 'Letters', 'Next'], ['numbers', 'Numbers, after 123', 'Next'], ['symbols', 'Symbols, after #+=', 'Done']].forEach(function (l) {
    var g = al(b, { name: l[1], dir: 'V', gap: 12 }, ctx);
    var cap = al(g, { name: 'Caption', dir: 'H', px: PX }, ctx);
    txt(cap, l[1], { size: 20, weight: 'xbold' }, ctx);
    g.appendChild(keyboardPanel(l[0], l[2], ctx));
  });
  retheme(b, ctx);
  return b;
}

// ---------- run ----------

await start();
figma.currentPage.children.filter(function (n) { return n.name.indexOf('Event editor /') === 0; }).forEach(function (n) { n.remove(); });

var steps = [
  ['new', function (n, c) { return editorFrame(n, c, NEW, { focus: 'title', keys: true, layer: 'letters' }); }],
  ['edit', function (n, c) { return editorFrame(n, c, EDIT, {}); }],
  ['pick-time', function (n, c) { return editorFrame(n, c, EDIT, { keys: true, picking: 'start time' }); }],
  ['place-numbers', function (n, c) { return editorFrame(n, c, EDIT, { focus: 'place', keys: true, layer: 'numbers' }); }],
  ['save-repeating', function (n, c) { return editorFrame(n, c, EDIT, { sheet: 'save' }); }],
  ['delete-confirm', function (n, c) { return deleteFrame(n, c.dark ? 'Week view / dark' : 'Week view / light', c); }],
  ['save-failed', function (n, c) { return editorFrame(n, c, EDIT, { failed: true }); }],
  ['keyboard', function (n, c) { return keyboardBoard(n, c); }]
];
var frames = [];
var outs = [];
steps.forEach(function (s, i) {
  var label = 'Event editor / ' + (i + 1) + ' ' + s[0].replace(/-/g, ' ');
  var l = s[1](label + ', light', LIGHT_CTX);
  var d = s[1](label + ', dark', DARK_CTX);
  frames.push(l, d);
  var file = s[0] === 'keyboard' ? 'keyboard' : 'event-editor-' + s[0];
  outs.push([l, file + '-light.png'], [d, file + '-dark.png']);
});
place(frames, bottomOfOthers('Event editor /'));
var saved = await exportAll(outs);
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved };
