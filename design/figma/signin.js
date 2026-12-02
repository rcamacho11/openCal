// openCal sign-in (Proton, Outlook, iCloud, and Google by share link): every step on the wall, at 1280 x 800 in light and dark.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js signin.js --out out --file openCal
//
// The flow follows POST /api/accounts/proton/connect (docs/api.md):
//   choose service -> password -> (wrong password) -> 2FA code if asked -> human check if asked -> signing in
//   -> pick calendars -> the week view.
// Every step has the same top bar, words on the left and the thing to touch on the right.

var LEFT_W = 430;
var BODY_GAP = 80;
var RIGHT_W = W - PX * 2 - LEFT_W - BODY_GAP;
var KB_H = 286;
var ACCOUNT = 'alex.park@proton.me';

// ---------- pieces ----------

function topBar(parent, title, ctx, service) {
  var t = al(parent, { name: 'Top bar', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(t);
  var l = al(t, { name: 'Back and title', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  iconButton(l, 'back', 'Back', ctx);
  txt(l, title, { size: 18, weight: 'xbold', token: 'theme/muted' }, ctx);
  if (service) {
    var chip = al(l, { name: 'Source chip', dir: 'H', px: 12, h: 30, radius: 8, fill: 'theme/raised', align: 'CENTER' }, ctx);
    chip.counterAxisSizingMode = 'FIXED';
    txt(chip, service, { size: 13, weight: 'xbold' }, ctx);
  }
  iconButton(t, 'close', 'Close', ctx);
  return t;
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

// A text field. state: '', 'focus' or 'error'.
function field(parent, label, value, state, ctx, masked) {
  var g = al(parent, { name: label, dir: 'V', gap: 8 }, ctx);
  g.layoutAlign = 'STRETCH';
  txt(g, label, { size: 14, weight: 'xbold', token: 'theme/muted' }, ctx);
  var input = al(g, { name: 'Input', dir: 'H', gap: 2, px: 18, h: 60, radius: 14, align: 'CENTER', fill: state ? 'theme/surface' : 'theme/raised' }, ctx);
  stretch(input);
  input.counterAxisSizingMode = 'FIXED';
  if (state) {
    stroke(input, state === 'error' ? 'theme/error' : 'theme/accent', ctx, 2);
    input.strokeAlign = 'INSIDE';
  }
  var t = txt(input, masked ? value.replace(/./g, '•') : value, { size: masked ? 22 : 18, weight: 'bold' }, ctx);
  if (masked) t.letterSpacing = { unit: 'PIXELS', value: 2 };
  if (state === 'focus') {
    var caret = figma.createRectangle();
    caret.name = 'Caret';
    caret.resize(2, 26);
    fill(caret, 'theme/accent', ctx);
    input.appendChild(caret);
  }
  if (masked) {
    var gapper = figma.createFrame();
    gapper.name = 'Space';
    gapper.fills = [];
    input.appendChild(gapper);
    gapper.layoutGrow = 1;
    var show = al(input, { name: 'Show', dir: 'H', px: 14, h: 40, radius: 999, fill: 'theme/raised', align: 'CENTER' }, ctx);
    show.counterAxisSizingMode = 'FIXED';
    txt(show, 'Show', { size: 14, weight: 'xbold' }, ctx);
  }
  return g;
}

function buttons(parent, list, ctx) {
  var r = al(parent, { name: 'Buttons', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  list.forEach(function (b) { button(r, b[0], b[1], ctx, b[2]); });
  return r;
}

// openCal's own keyboard, docked at the bottom. Keys are 54 tall, wide enough for a thumb.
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
    [['123', wide], ['@'], ['Space', inner - 2 * wide - 2 * k - 4 * 8], ['.'], ['Next', wide, true]]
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

function numpad(parent, ctx) {
  var pad = al(parent, { name: 'Number pad', dir: 'V', gap: 10, align: 'CENTER' }, ctx);
  pad.layoutAlign = 'STRETCH';
  [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['', '0', 'Delete']].forEach(function (row, i) {
    var r = al(pad, { name: 'Row ' + (i + 1), dir: 'H', gap: 10 }, ctx);
    row.forEach(function (key) {
      var c = al(r, { name: key || 'Empty', dir: 'H', w: 124, h: 76, radius: 16, align: 'CENTER', justify: 'CENTER', fill: key ? (key.length > 1 ? 'theme/raised' : 'theme/surface') : null }, ctx);
      if (key) txt(c, key, { size: key.length > 1 ? 17 : 28, weight: 'xbold' }, ctx);
    });
  });
  return pad;
}

function codeBoxes(parent, digits, ctx) {
  var r = al(parent, { name: 'Code', dir: 'H', gap: 10 }, ctx);
  for (var i = 0; i < 6; i++) {
    var focus = i === digits.length;
    var c = al(r, { name: 'Digit ' + (i + 1), dir: 'H', w: 60, h: 76, radius: 14, align: 'CENTER', justify: 'CENTER', fill: focus ? 'theme/surface' : 'theme/raised' }, ctx);
    if (focus) { stroke(c, 'theme/accent', ctx, 2); c.strokeAlign = 'INSIDE'; }
    if (digits[i]) txt(c, digits[i], { size: 32, weight: 'xbold' }, ctx);
    if (focus) {
      var caret = figma.createRectangle();
      caret.name = 'Caret';
      caret.resize(2, 34);
      fill(caret, 'theme/accent', ctx);
      c.appendChild(caret);
    }
  }
  return r;
}

// A stand-in QR code. It is always dark on white, in both themes, so any phone can scan it.
// It carries Proton's verify link with the token; the link itself is never shown as text.
function qr(parent, size) {
  var n = 29;
  var cell = size / n;
  var q = figma.createFrame();
  q.name = 'QR code';
  q.resize(size, size);
  q.fills = [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 } }];
  var seed = 7;
  function rnd() { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; }
  function finder(x, y) { return (x < 8 && y < 8) || (x >= n - 8 && y < 8) || (x < 8 && y >= n - 8); }
  function dot(x, y, w) {
    var r = figma.createRectangle();
    r.resize(cell * w, cell * w);
    r.x = x * cell; r.y = y * cell;
    r.fills = [{ type: 'SOLID', color: { r: 0.07, g: 0.08, b: 0.1 } }];
    q.appendChild(r);
  }
  for (var y = 0; y < n; y++) for (var x = 0; x < n; x++) if (!finder(x, y) && rnd() < 0.48) dot(x, y, 1);
  [[0, 0], [n - 7, 0], [0, n - 7]].forEach(function (p) {
    var outer = figma.createRectangle();
    outer.resize(cell * 7, cell * 7); outer.x = p[0] * cell; outer.y = p[1] * cell;
    outer.fills = [];
    outer.strokes = [{ type: 'SOLID', color: { r: 0.07, g: 0.08, b: 0.1 } }];
    outer.strokeWeight = cell; outer.strokeAlign = 'INSIDE'; outer.cornerRadius = cell;
    q.appendChild(outer);
    dot(p[0] + 2, p[1] + 2, 3);
  });
  parent.appendChild(q);
  return q;
}

function toggle(parent, on, ctx) {
  var t = al(parent, { name: on ? 'Switch on' : 'Switch off', dir: 'H', px: 4, w: 60, h: 36, radius: 18, align: 'CENTER', justify: on ? 'MAX' : 'MIN', fill: on ? 'theme/accent' : 'theme/line' }, ctx);
  circle(t, 28, 'theme/surface', ctx);
  return t;
}

function check(parent, on, ctx) {
  var c = al(parent, { name: on ? 'Checked' : 'Not checked', dir: 'H', w: 32, h: 32, radius: 16, align: 'CENTER', justify: 'CENTER', fill: on ? 'theme/accent' : 'theme/surface' }, ctx);
  if (on) icon(c, 'done', 20, 'theme/onAccent', ctx);
  else { stroke(c, 'theme/muted', ctx, 2); c.strokeAlign = 'INSIDE'; }
  return c;
}

// ---------- steps ----------

function stepFrame(name, ctx, service) {
  var f = screen(name, ctx, 0);
  topBar(f, 'Add a calendar', ctx, service === undefined ? 'Proton' : service);
  return f;
}

function passwordFrame(name, ctx, wrong) {
  var f = stepFrame(name, ctx);
  var b = body(f, H - PY - 52 - KB_H, ctx);
  words(b.left, 'Sign in to Proton', 'Use the Proton account that has your calendars. openCal uses your password once to sign in, then forgets it.', ctx);
  space(b.left, 1, 4);
  hint(b.left, 'private', 'Your password is never saved.', 'theme/muted', ctx);
  field(b.right, 'Email or username', ACCOUNT, '', ctx);
  var pw = field(b.right, 'Password', 'correcthorse', wrong ? 'error' : 'focus', ctx, true);
  if (wrong) hint(pw, 'problem', 'That password didn’t work. Check it and try again.', 'theme/error', ctx);
  space(b.right, 1, 2);
  buttons(b.right, [['Sign in', 'primary']], ctx);
  keyboard(f, ctx);
  retheme(f, ctx);
  return f;
}

function twoFactorFrame(name, ctx) {
  var f = stepFrame(name, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, 'Enter your 2FA code', 'Open your authenticator app and type the 6 digit code it shows for Proton.', ctx);
  space(b.left, 1, 4);
  codeBoxes(b.left, ['4', '8', '1'], ctx);
  space(b.left, 1, 4);
  hint(b.left, 'time', 'This sign-in waits 5 minutes for the code.', 'theme/muted', ctx);
  space(b.left, 1, 4);
  buttons(b.left, [['Continue', 'disabled']], ctx);
  numpad(b.right, ctx);
  retheme(f, ctx);
  return f;
}

function humanFrame(name, ctx) {
  var f = stepFrame(name, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, 'Solve the check on your phone', 'Scan the code with your phone and solve the short puzzle on Proton’s page. When it says you’re done, tap Done here.', ctx);
  space(b.left, 1, 4);
  hint(b.left, 'time', 'This sign-in waits 5 minutes.', 'theme/muted', ctx);
  space(b.left, 1, 8);
  buttons(b.left, [['Done', 'primary', 'done'], ['Solve it here', 'secondary']], ctx);

  b.right.counterAxisAlignItems = 'CENTER';
  var card = al(b.right, { name: 'Scan card', dir: 'V', gap: 18, px: 32, py: 32, radius: 24, fill: 'theme/surface', align: 'CENTER' }, ctx);
  qr(card, 248);
  txt(card, 'Scan with your phone camera', { size: 17, weight: 'xbold' }, ctx);
  txt(card, 'Opens verify.proton.me', { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  retheme(f, ctx);
  return f;
}

// ---------- service window ----------
//
// A window on the wall that shows a service's own page: Proton's human check, or any check a
// service asks for later. The person solves it here with touch and
// openCal's keyboard. openCal only shows the page. It never fills in, reads or solves it.
// The address bar shows the real domain so people can see whose page it is, never the token.
// Phone stays available as a fallback, for when the page won't load inside openCal.

// o: service, title, domain, note, done (show a Done button), keys (dock the keyboard), page
function serviceWindow(name, ctx, o) {
  var f = screen(name, ctx, 0);
  f.paddingLeft = f.paddingRight = 16;
  f.paddingTop = 16;
  f.paddingBottom = o.keys ? 0 : 16;
  f.fills = solid('theme/background', ctx);

  var win = al(f, { name: 'Window', dir: 'V', gap: 0, w: W - 32, h: H - 32 - (o.keys ? KB_H - 16 : 0), radius: 24, fill: 'theme/surface' }, ctx);
  win.clipsContent = true;
  stroke(win, 'theme/line', ctx, 1);

  // Bar: close, whose page this is, and the way out.
  var bar = al(win, { name: 'Window bar', dir: 'H', gap: 14, px: 16, h: 80, align: 'CENTER' }, ctx);
  stretch(bar);
  bar.counterAxisSizingMode = 'FIXED';
  iconButton(bar, 'close', 'Close', ctx);
  var title = al(bar, { name: 'Title', dir: 'V', gap: 4 }, ctx);
  title.layoutGrow = 1;
  var tr = al(title, { name: 'Title row', dir: 'H', gap: 10, align: 'CENTER' }, ctx);
  txt(tr, o.title, { size: 20, weight: 'xbold' }, ctx);
  var chip = al(tr, { name: 'Source chip', dir: 'H', px: 10, h: 26, radius: 8, fill: 'theme/raised', align: 'CENTER' }, ctx);
  chip.counterAxisSizingMode = 'FIXED';
  txt(chip, o.service, { size: 12, weight: 'xbold' }, ctx);
  var addr = al(title, { name: 'Address', dir: 'H', gap: 6, align: 'CENTER' }, ctx);
  icon(addr, 'private', 16, 'theme/success', ctx);
  txt(addr, o.domain, { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  if (o.phone) button(bar, 'Use my phone', 'secondary', ctx);
  if (o.done) button(bar, 'Done', 'primary', ctx, 'done');

  var line = figma.createRectangle();
  line.name = 'Divider';
  line.resize(W - 32, 1);
  fill(line, 'theme/line', ctx);
  win.appendChild(line);

  // The page itself. In the design it is a marked area, not a copy of the service's page.
  var page = al(win, { name: 'Service page', dir: 'V', gap: 14, align: 'CENTER', justify: 'CENTER', fill: 'theme/background' }, ctx);
  page.layoutAlign = 'STRETCH';
  page.layoutGrow = 1;
  var area = al(page, { name: 'Page area', dir: 'V', gap: 10, w: o.page[0], h: o.page[1], radius: 16, align: 'CENTER', justify: 'CENTER' }, ctx);
  stroke(area, 'theme/muted', ctx, 2);
  area.dashPattern = [10, 8];
  txt(area, o.service + '’s page', { size: 22, weight: 'xbold', token: 'theme/muted' }, ctx);
  para(area, o.inside, o.page[0] - 80, { size: 15, weight: 'bold', token: 'theme/muted', align: 'CENTER', lineHeight: 22 }, ctx);
  if (o.note) {
    var n = al(page, { name: 'Note', dir: 'H', gap: 10, align: 'CENTER' }, ctx);
    icon(n, 'time', 18, 'theme/muted', ctx);
    txt(n, o.note, { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
  }
  if (o.keys) keyboard(f, ctx);
  retheme(f, ctx);
  return f;
}

function protonCheckWindow(name, ctx) {
  return serviceWindow(name, ctx, {
    service: 'Proton', title: 'Check that you’re a person', domain: 'verify.proton.me',
    inside: 'Proton’s puzzle shows here, full size. Solve it with your finger, then tap Done.',
    note: 'This sign-in waits 5 minutes.', done: true, phone: true, page: [560, 360]
  });
}

function unlockingFrame(name, ctx) {
  var f = stepFrame(name, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, 'Signing in', 'openCal is opening your Proton calendars. Proton keeps them encrypted, so this takes a few seconds.', ctx);
  space(b.left, 1, 4);
  hint(b.left, 'private', 'openCal forgets your password when this finishes.', 'theme/muted', ctx);

  var list = al(b.right, { name: 'Steps', dir: 'V', gap: 0, px: 12, py: 12, radius: 24, fill: 'theme/surface' }, ctx);
  list.layoutAlign = 'STRETCH';
  [['done', 'Password checked'], ['now', 'Unlocking your calendars'], ['next', 'Finding your calendars']].forEach(function (s) {
    var r = al(list, { name: s[1], dir: 'H', gap: 18, px: 16, h: 76, align: 'CENTER' }, ctx);
    stretch(r);
    r.counterAxisSizingMode = 'FIXED';
    var mark = al(r, { name: 'Mark', dir: 'H', w: 36, h: 36, radius: 18, align: 'CENTER', justify: 'CENTER', fill: s[0] === 'done' ? 'theme/success' : (s[0] === 'now' ? 'theme/accent' : 'theme/raised') }, ctx);
    if (s[0] === 'done') icon(mark, 'done', 20, 'theme/onAccent', ctx);
    if (s[0] === 'now') icon(mark, 'sync', 20, 'theme/onAccent', ctx);
    txt(r, s[1], { size: 19, weight: s[0] === 'next' ? 'bold' : 'xbold', token: s[0] === 'next' ? 'theme/muted' : 'theme/text' }, ctx);
  });
  retheme(f, ctx);
  return f;
}

// name, events, on, person
var CALENDARS = [
  ['Alex', '36 events coming up', true, 'Alex'],
  ['Work', '52 events coming up', true, 'Alex'],
  ['Park family', '18 events coming up', true, 'Family'],
  ['Leo’s soccer', '9 events coming up', true, 'Leo'],
  ['Holidays', '12 events coming up', false, 'Family']
];

function personPicker(parent, chosen, on, ctx) {
  var r = al(parent, { name: 'Person', dir: 'H', gap: 4, align: 'CENTER' }, ctx);
  HOUSEHOLD.forEach(function (p) {
    var sel = p[0] === chosen;
    var holder = bubble(r, p[0], 36, true, ctx);
    if (!sel) { holder.strokes = []; holder.fills = []; holder.opacity = 0.35; }
  });
  if (!on) r.opacity = 0.4;
  return r;
}

function pickFrame(name, ctx) {
  var f = stepFrame(name, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, 'Choose calendars to show', 'Tap a person to say whose calendar it is. Their color goes on every event from it.', ctx);
  space(b.left, 1, 4);
  var acct = al(b.left, { name: 'Account', dir: 'H', gap: 10, align: 'CENTER' }, ctx);
  icon(acct, 'done', 20, 'theme/success', ctx);
  txt(acct, 'Signed in as ' + ACCOUNT, { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
  space(b.left, 1, 8);
  buttons(b.left, [['Add 4 calendars', 'primary']], ctx);

  var list = al(b.right, { name: 'Calendars', dir: 'V', gap: 10 }, ctx);
  list.layoutAlign = 'STRETCH';
  CALENDARS.forEach(function (c) {
    var r = al(list, { name: c[0], dir: 'H', gap: 16, px: 18, h: 76, radius: 18, align: 'CENTER', fill: 'theme/surface' }, ctx);
    stretch(r);
    r.counterAxisSizingMode = 'FIXED';
    check(r, c[2], ctx);
    var w = al(r, { name: 'Name', dir: 'V', gap: 2 }, ctx);
    w.layoutGrow = 1;
    txt(w, c[0], { size: 18, weight: 'xbold', token: c[2] ? 'theme/text' : 'theme/muted' }, ctx);
    txt(w, c[1], { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
    personPicker(r, c[3], c[2], ctx);
  });

  // Editing is opt-in, off until someone turns it on.
  var edit = al(b.right, { name: 'Allow editing', dir: 'H', gap: 16, px: 18, h: 76, radius: 18, align: 'CENTER', fill: 'theme/surface' }, ctx);
  stretch(edit);
  edit.counterAxisSizingMode = 'FIXED';
  var ew = al(edit, { name: 'Words', dir: 'V', gap: 2 }, ctx);
  ew.layoutGrow = 1;
  txt(ew, 'Add and change events from the wall', { size: 17, weight: 'xbold' }, ctx);
  txt(ew, 'Off means this screen only shows these calendars.', { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  toggle(edit, false, ctx);
  retheme(f, ctx);
  return f;
}

// ---------- other services (designed now, built later) ----------
//
// Each service signs in its own way, so each gets its own middle step. All of them end on the
// same "Choose calendars to show" step as Proton.
//   Proton   password, 2FA, human check (built in version 1)
//   Google   no sign-in: the steps to copy the calendar's secret address, then Paste a share link.
//            Google's code sign-in doesn't allow calendars, and its page can't load inside openCal.
//   Outlook  no sign-in either: the steps to publish the calendar and copy its ICS link. Signing
//            in would need openCal registered with Microsoft.
//   iCloud   Apple ID email and an app-specific password, made at account.apple.com (CalDAV)

// name, what it covers, built in version 1
var SERVICES = [
  ['Proton', 'Proton Calendar. Works on the free plan.', true],
  ['Google', 'Google Calendar, added with its share link. Read only.', false],
  ['Outlook', 'Outlook.com, Hotmail and Microsoft 365, added with its share link. Read only.', false],
  ['iCloud', 'Apple Calendar from your iPhone, iPad or Mac.', false]
];

// The service name is written out as text, never a logo (docs/ui-ux.md).
function serviceRow(parent, s, v1, ctx) {
  var ready = s[2] || !v1;
  var r = al(parent, { name: s[0], dir: 'H', gap: 18, px: 24, h: 88, radius: 20, fill: 'theme/surface', align: 'CENTER' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  var w = al(r, { name: 'Words', dir: 'V', gap: 4 }, ctx);
  w.layoutGrow = 1;
  txt(w, s[0], { size: 22, weight: 'xbold' }, ctx);
  txt(w, s[1], { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
  if (ready) icon(r, 'forward', 24, 'theme/muted', ctx);
  else {
    var later = al(r, { name: 'Coming later', dir: 'H', px: 12, h: 30, radius: 8, fill: 'theme/raised', align: 'CENTER' }, ctx);
    later.counterAxisSizingMode = 'FIXED';
    txt(later, 'Coming later', { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
    w.opacity = 0.45;
  }
  return r;
}

// v1: only Proton works, the others show "Coming later" and can't be tapped.
function serviceFrame(name, ctx, v1) {
  var f = stepFrame(name, ctx, '');
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, 'Which calendar do you use?', 'Sign in once and openCal keeps your events up to date. You can add more accounts later in Settings.', ctx);
  space(b.left, 1, 4);
  hint(b.left, 'private', 'openCal never keeps your account password.', 'theme/muted', ctx);
  var list = al(b.right, { name: 'Services', dir: 'V', gap: 12 }, ctx);
  list.layoutAlign = 'STRETCH';
  SERVICES.forEach(function (s) { serviceRow(list, s, v1, ctx); });
  retheme(f, ctx);
  return f;
}

// A service openCal adds by its link instead of a sign-in (Google, Outlook): the steps to
// copy the link on a computer, then on to Paste a share link. These calendars show read only.
// o: service, title, lead, head, steps, note
function linkStepsFrame(name, ctx, o) {
  var f = stepFrame(name, ctx, o.service);
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, o.title, o.lead, ctx);
  space(b.left, 1, 4);
  hint(b.left, 'private', 'Keep the link private. Anyone who has it can see the calendar.', 'theme/muted', ctx);
  space(b.left, 1, 8);
  buttons(b.left, [['Paste the link', 'primary'], ['Cancel', 'secondary']], ctx);

  var card = al(b.right, { name: 'Steps', dir: 'V', gap: 0, px: 12, py: 12, radius: 24, fill: 'theme/surface' }, ctx);
  card.layoutAlign = 'STRETCH';
  var head = al(card, { name: 'Head', dir: 'H', px: 16, h: 56, align: 'CENTER' }, ctx);
  txt(head, o.head, { size: 15, weight: 'xbold', token: 'theme/muted' }, ctx);
  o.steps.forEach(function (s, i) {
    var r = al(card, { name: 'Step ' + (i + 1), dir: 'H', gap: 16, px: 16, h: 72, align: 'CENTER' }, ctx);
    stretch(r);
    r.counterAxisSizingMode = 'FIXED';
    var m = al(r, { name: 'Number', dir: 'H', w: 40, h: 40, radius: 20, fill: 'theme/raised', align: 'CENTER', justify: 'CENTER' }, ctx);
    txt(m, String(i + 1), { size: 17, weight: 'xbold' }, ctx);
    para(r, s, RIGHT_W - 24 - 32 - 56, { size: 18, weight: 'bold', lineHeight: 24 }, ctx);
  });
  var sub = al(card, { name: 'Note', dir: 'H', gap: 10, px: 16, py: 14, align: 'MIN' }, ctx);
  stretch(sub);
  icon(sub, o.noteIcon || 'share link', 18, 'theme/muted', ctx);
  para(sub, o.note, RIGHT_W - 24 - 32 - 28, { size: 15, weight: 'bold', token: 'theme/muted', lineHeight: 22 }, ctx);
  retheme(f, ctx);
  return f;
}

// Google: its code sign-in doesn't allow calendars. Subscribed calendars (sports, holidays)
// belong to someone else, so Google shows them no secret address.
function googleFrame(name, ctx) {
  return linkStepsFrame(name, ctx, {
    service: 'Google', title: 'Add Google with its share link',
    lead: 'Google doesn’t let openCal sign in to calendars, so each calendar is added with its secret address. It shows here read only.',
    head: 'On a computer, at calendar.google.com',
    steps: [
      'Click the gear, then Settings',
      'Under Settings for my calendars, click your name, then Integrate calendar',
      'Copy Secret address in iCal format, the one with dots, not the public one',
      'Back here, tap Paste the link and add it'
    ],
    note: 'Calendars you subscribed to, like sports or holidays, have no secret address. Use the link you subscribed with.'
  });
}

// Outlook: signing in needs openCal registered with Microsoft, so Outlook is added by its
// published link instead. Work accounts may have publishing turned off by their admin.
function outlookFrame(name, ctx) {
  return linkStepsFrame(name, ctx, {
    service: 'Outlook', title: 'Add Outlook with its share link',
    lead: 'Outlook gives each calendar a link you can publish, so there’s nothing to sign in to. It shows here read only.',
    head: 'On a computer, at outlook.com',
    steps: [
      'Click the gear, then Calendar, then Shared calendars',
      'Under Publish a calendar, pick the calendar and Can view all details, then Publish',
      'Copy the ICS link, not the HTML one',
      'Back here, tap Paste the link and add it'
    ],
    noteIcon: 'problem',
    note: 'Work and school accounts may have publishing turned off. Ask whoever runs your Microsoft 365.'
  });
}

// iCloud: Apple ID email and an app-specific password, never the Apple ID password.
function icloudFrame(name, ctx) {
  var f = stepFrame(name, ctx, 'iCloud');
  var b = body(f, H - PY - 52 - KB_H, ctx);
  words(b.left, 'Sign in to iCloud', 'Use an app-specific password, not your Apple ID password. Make one at account.apple.com under Sign-In and Security.', ctx);
  space(b.left, 1, 4);
  hint(b.left, 'private', 'The app password is kept encrypted on this device.', 'theme/muted', ctx);
  field(b.right, 'Apple ID email', 'alex.park@icloud.com', '', ctx);
  field(b.right, 'App-specific password', 'abcdefghijklmnop', 'focus', ctx, true);
  space(b.right, 1, 2);
  buttons(b.right, [['Sign in', 'primary']], ctx);
  keyboard(f, ctx);
  retheme(f, ctx);
  return f;
}

// ---------- run ----------

await start();
// Steps are numbered in their names, so clear every old sign-in frame before drawing.
removePrefix('Sign in /');

var steps = [
  ['choose-service', serviceFrame, false],
  ['choose-service-v1', serviceFrame, true],
  ['password', passwordFrame, false],
  ['wrong-password', passwordFrame, true],
  ['2fa', twoFactorFrame],
  ['human-check', protonCheckWindow],
  ['human-check-phone', humanFrame],
  ['signing-in', unlockingFrame],
  ['pick-calendars', pickFrame],
  ['google', googleFrame],
  ['outlook', outlookFrame],
  ['icloud', icloudFrame, false]
];
var frames = [];
var outs = [];
steps.forEach(function (s, i) {
  var label = 'Sign in / ' + (i + 1) + ' ' + s[0].replace(/-/g, ' ');
  var l = s[1](label + ', light', LIGHT_CTX, s[2]);
  var d = s[1](label + ', dark', DARK_CTX, s[2]);
  frames.push(l, d);
  outs.push([l, 'signin-' + s[0] + '-light.png'], [d, 'signin-' + s[0] + '-dark.png']);
});
var saved = await exportAll(outs);
var layout = await organize();
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved, layout: layout };
