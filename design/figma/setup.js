// openCal first run setup: Wi-Fi, and the clock when Wi-Fi is skipped. Also the Wi-Fi and the
// date and time pages that open from the Device tab in Settings, since they are the same screens.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js setup.js --out out --file openCal
//
// First run order:
//   splash -> Wi-Fi (only when the wall is offline) -> location -> add your first calendar (splash.js)
//   Skip for now -> set the date and time -> location -> first run offline: import a file or add events yourself
// Location is set on first run, and can be changed later in Settings, on the Device tab. Online,
// first run finds it from the internet address by itself and turns on Set automatically, which
// keeps it up to date if the wall moves. Offline, or when that fails, search the city list on the
// device or type latitude and longitude. Picking a place by hand turns Set automatically off.
// Skip for now leaves it empty.
//
// Wi-Fi: pick a network -> password with the on-screen keyboard -> connecting -> add your first
// calendar, or "couldn't connect" with a way back.

var LEFT_W = 430;
var BODY_GAP = 80;
var RIGHT_W = W - PX * 2 - LEFT_W - BODY_GAP;
var KB_H = 286;
var HOME = 'Park home';

// ---------- pieces (the same shapes as signin.js) ----------

function appIcon(parent, size) {
  var a = COMP['Logo / App icon'].createInstance();
  a.rescale(size / a.width);
  parent.appendChild(a);
  return a;
}

// Top bar: Back and a title, or the name when there is nothing to go back to.
function topBar(parent, title, back, ctx) {
  var t = al(parent, { name: 'Top bar', dir: 'H', gap: 16, h: 52, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(t);
  t.counterAxisSizingMode = 'FIXED';
  var l = al(t, { name: 'Back and title', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  if (back) {
    iconButton(l, 'back', 'Back', ctx);
    txt(l, title, { size: 18, weight: 'xbold', token: 'theme/muted' }, ctx);
  } else {
    appIcon(l, 40);
    txt(l, 'openCal', { size: 24, weight: 'xbold' }, ctx);
  }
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

function hint(parent, iconName, text, token, ctx, width) {
  var r = al(parent, { name: 'Hint', dir: 'H', gap: 10, align: 'MIN' }, ctx);
  icon(r, iconName, 20, token, ctx);
  para(r, text, (width || LEFT_W) - 30, { size: 15, weight: 'bold', token: token, lineHeight: 21 }, ctx);
  return r;
}

function buttons(parent, list, ctx) {
  var r = al(parent, { name: 'Buttons', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  list.forEach(function (b) { button(r, b[0], b[1], ctx, b[2]); });
  return r;
}

// Password field with Show. state: 'focus' or 'error'.
function passwordField(parent, label, value, state, ctx) {
  var g = al(parent, { name: label, dir: 'V', gap: 8 }, ctx);
  g.layoutAlign = 'STRETCH';
  txt(g, label, { size: 14, weight: 'xbold', token: 'theme/muted' }, ctx);
  var input = al(g, { name: 'Input', dir: 'H', gap: 2, px: 18, h: 60, radius: 14, align: 'CENTER', fill: 'theme/surface' }, ctx);
  stretch(input);
  input.counterAxisSizingMode = 'FIXED';
  stroke(input, state === 'error' ? 'theme/error' : 'theme/accent', ctx, 2);
  input.strokeAlign = 'INSIDE';
  var t = txt(input, value.replace(/./g, '•'), { size: 22, weight: 'bold' }, ctx);
  t.letterSpacing = { unit: 'PIXELS', value: 2 };
  if (state === 'focus') {
    var caret = figma.createRectangle();
    caret.name = 'Caret';
    caret.resize(2, 26);
    fill(caret, 'theme/accent', ctx);
    input.appendChild(caret);
  }
  var gapper = figma.createFrame();
  gapper.name = 'Space';
  gapper.fills = [];
  input.appendChild(gapper);
  gapper.layoutGrow = 1;
  var show = al(input, { name: 'Show', dir: 'H', px: 14, h: 40, radius: 999, fill: 'theme/raised', align: 'CENTER' }, ctx);
  show.counterAxisSizingMode = 'FIXED';
  txt(show, 'Show', { size: 14, weight: 'xbold' }, ctx);
  return g;
}

// openCal's keyboard, docked at the bottom, as in signin.js. enter: the accent key's word.
function keyboard(frame, enter, ctx) {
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
    [['123', wide], ['-'], ['Space', inner - 2 * wide - 2 * k - 4 * 8], ['.'], [enter, wide, true]]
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

// A round mark for a step: done (success), now (accent), next (raised).
function stepMark(parent, state, ctx) {
  var m = al(parent, { name: 'Mark', dir: 'H', w: 36, h: 36, radius: 18, align: 'CENTER', justify: 'CENTER', fill: state === 'done' ? 'theme/success' : (state === 'now' ? 'theme/accent' : 'theme/raised') }, ctx);
  if (state === 'done') icon(m, 'done', 20, 'theme/onAccent', ctx);
  if (state === 'now') icon(m, 'sync', 20, 'theme/onAccent', ctx);
  if (state === 'failed') { fill(m, 'theme/error', ctx); icon(m, 'close', 20, 'theme/onAccent', ctx); }
  return m;
}

// ---------- Wi-Fi ----------

// Signal strength: the wifi icon with its outer arcs faded. 3 bars is full.
function signal(parent, bars, ctx) {
  var i = icon(parent, 'wifi', 26, null, ctx);
  var arcs = i.findAll(function (n) { return n.type === 'VECTOR'; });
  // Vectors come in drawing order: outer arc, middle arc, inner arc, dot.
  for (var a = 0; a < 3 - bars && a < arcs.length; a++) arcs[a].opacity = 0.25;
  i.name = 'Signal ' + bars + ' of 3';
  return i;
}

// name, bars, locked
var NETWORKS = [
  [HOME, 3, true],
  [HOME + ' 5G', 3, true],
  ['Rivera family', 2, true],
  ['Library guest', 1, false],
  ['Apartment 4B', 1, true]
];

// n[3]: the wall is on this network now (Settings only).
function networkRow(parent, n, ctx) {
  var r = al(parent, { name: n[0], dir: 'H', gap: 18, px: 20, h: 72, radius: 18, align: 'CENTER', fill: 'theme/surface' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  signal(r, n[1], ctx);
  var t = txt(r, n[0], { size: 19, weight: 'xbold' }, ctx);
  t.layoutGrow = 1;
  // A lock with the word, so "needs a password" never rests on an icon alone.
  if (n[3]) {
    var on = al(r, { name: 'Connected', dir: 'H', gap: 6, align: 'CENTER' }, ctx);
    icon(on, 'done', 20, 'theme/success', ctx);
    txt(on, 'Connected', { size: 14, weight: 'xbold', token: 'theme/success' }, ctx);
    return r;
  }
  if (n[2]) {
    var lock = al(r, { name: 'Password', dir: 'H', gap: 6, align: 'CENTER' }, ctx);
    icon(lock, 'private', 18, 'theme/muted', ctx);
    txt(lock, 'Password', { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
  } else txt(r, 'Open', { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
  icon(r, 'forward', 22, 'theme/muted', ctx);
  return r;
}

// settings: the page from Settings > Device > Wi-Fi, with the network in use at the top.
function wifiListFrame(name, ctx, settings) {
  var f = screen(name, ctx, 0);
  topBar(f, 'Settings', !!settings, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  if (settings) {
    words(b.left, 'Wi-Fi', 'openCal is on ' + HOME + '. Pick another network to switch. Your calendars stay on screen while it changes.', ctx);
    space(b.left, 1, 8);
    buttons(b.left, [['Forget ' + HOME, 'secondary']], ctx);
  } else {
    words(b.left, 'Connect to Wi-Fi', 'openCal needs the internet to bring in your calendars and set the clock. Pick your home network.', ctx);
    space(b.left, 1, 4);
    hint(b.left, 'share link', 'Using a network cable? This step skips itself once the cable is in.', 'theme/muted', ctx);
    space(b.left, 1, 8);
    buttons(b.left, [['Skip for now', 'secondary']], ctx);
  }

  var head = al(b.right, { name: 'List head', dir: 'H', px: 4, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(head);
  txt(head, 'Networks nearby', { size: 15, weight: 'xbold', token: 'theme/muted' }, ctx);
  button(head, 'Look again', 'secondary', ctx, 'sync');
  var list = al(b.right, { name: 'Networks', dir: 'V', gap: 10 }, ctx);
  list.layoutAlign = 'STRETCH';
  NETWORKS.forEach(function (n, i) { networkRow(list, settings && i === 0 ? n.concat([true]) : n, ctx); });
  // A network that hides its name: type the name and the password.
  var other = al(list, { name: 'Other network', dir: 'H', gap: 18, px: 20, h: 72, radius: 18, align: 'CENTER', fill: 'theme/raised' }, ctx);
  stretch(other);
  other.counterAxisSizingMode = 'FIXED';
  icon(other, 'add', 26, null, ctx);
  var ot = txt(other, 'Other network', { size: 19, weight: 'xbold' }, ctx);
  ot.layoutGrow = 1;
  txt(other, 'Type its name', { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
  retheme(f, ctx);
  return f;
}

function wifiPasswordFrame(name, ctx) {
  var f = screen(name, ctx, 0);
  topBar(f, 'Set up openCal', true, ctx);
  var b = body(f, H - PY - 52 - KB_H, ctx);
  words(b.left, 'Password for ' + HOME, 'It’s often on a sticker on your router. Letters and numbers must match exactly.', ctx);
  var net = al(b.right, { name: 'Network', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  signal(net, 3, ctx);
  txt(net, HOME, { size: 19, weight: 'xbold' }, ctx);
  passwordField(b.right, 'Wi-Fi password', 'sunflower42', 'focus', ctx);
  hint(b.right, 'private', 'Saved on this device so the wall can reconnect after a power cut.', 'theme/muted', ctx, RIGHT_W);
  keyboard(f, 'Connect', ctx);
  retheme(f, ctx);
  return f;
}

// steps: [state, words]
function stepsCard(parent, steps, ctx) {
  var list = al(parent, { name: 'Steps', dir: 'V', gap: 0, px: 12, py: 12, radius: 24, fill: 'theme/surface' }, ctx);
  list.layoutAlign = 'STRETCH';
  steps.forEach(function (s) {
    var r = al(list, { name: s[1], dir: 'H', gap: 18, px: 16, h: 76, align: 'CENTER' }, ctx);
    stretch(r);
    r.counterAxisSizingMode = 'FIXED';
    stepMark(r, s[0], ctx);
    var quiet = s[0] === 'next';
    txt(r, s[1], { size: 19, weight: quiet ? 'bold' : 'xbold', token: quiet ? 'theme/muted' : (s[0] === 'failed' ? 'theme/error' : 'theme/text') }, ctx);
  });
  return list;
}

function wifiConnectingFrame(name, ctx) {
  var f = screen(name, ctx, 0);
  topBar(f, 'Set up openCal', true, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, 'Connecting to ' + HOME, 'This takes a few seconds. The next step opens by itself.', ctx);
  stepsCard(b.right, [['done', 'Joined ' + HOME], ['now', 'Reaching the internet'], ['next', 'Setting the clock']], ctx);
  retheme(f, ctx);
  return f;
}

// The password was wrong, or the network let the wall in but there's no internet behind it.
// Both land here with the reason in plain words. The password one is shown. With no internet the
// first step is done, the second fails, and the words say "Joined Park home, but couldn't reach
// the internet. Check that your router is online." with Try again in place of the password button.
function wifiFailedFrame(name, ctx) {
  var f = screen(name, ctx, 0);
  topBar(f, 'Set up openCal', true, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, 'Couldn’t connect to ' + HOME, 'The password didn’t work. Check it on the router sticker and type it again.', ctx);
  space(b.left, 1, 8);
  buttons(b.left, [['Type the password again', 'primary'], ['Other networks', 'secondary']], ctx);
  stepsCard(b.right, [['failed', 'Password didn’t work'], ['next', 'Reaching the internet'], ['next', 'Setting the clock']], ctx);
  retheme(f, ctx);
  return f;
}

// ---------- date, time and time zone ----------
//
// With internet the clock sets itself, so first run skips this screen. After Skip for now it
// opens before the calendar choices. Date and time are typed on a number pad, since stepping
// through minutes would take dozens of taps. Once Wi-Fi is connected the clock corrects itself.

var ZONE = ['Central Time', 'Chicago, UTC−6'];

// A plain text field. state: '', 'focus' or 'error'. caretAt: true draws the caret after the value.
function textField(parent, label, value, state, ctx, w) {
  var g = al(parent, { name: label, dir: 'V', gap: 8 }, ctx);
  if (w) { g.resize(w, 10); g.counterAxisSizingMode = 'FIXED'; } else g.layoutAlign = 'STRETCH';
  txt(g, label, { size: 14, weight: 'xbold', token: 'theme/muted' }, ctx);
  var input = al(g, { name: 'Input', dir: 'H', gap: 2, px: 18, h: 60, radius: 14, align: 'CENTER', fill: state ? 'theme/surface' : 'theme/raised' }, ctx);
  stretch(input);
  input.counterAxisSizingMode = 'FIXED';
  if (state) {
    stroke(input, state === 'error' ? 'theme/error' : 'theme/accent', ctx, 2);
    input.strokeAlign = 'INSIDE';
  }
  txt(input, value, { size: 22, weight: 'xbold', token: value ? 'theme/text' : 'theme/muted' }, ctx);
  if (state === 'focus') {
    var caret = figma.createRectangle();
    caret.name = 'Caret';
    caret.resize(2, 26);
    fill(caret, 'theme/accent', ctx);
    input.appendChild(caret);
  }
  return g;
}

// AM and PM, styled like the other pill switches. Hidden when the device uses 24 hour time.
function ampm(parent, pm, ctx) {
  var g = al(parent, { name: 'AM or PM', dir: 'V', gap: 8 }, ctx);
  txt(g, ' ', { size: 14, weight: 'xbold' }, ctx);
  var track = al(g, { name: 'Track', dir: 'H', gap: 4, px: 4, h: 60, radius: 999, fill: 'theme/raised', align: 'CENTER' }, ctx);
  track.counterAxisSizingMode = 'FIXED';
  ['AM', 'PM'].forEach(function (k) {
    var on = (k === 'PM') === pm;
    var seg = al(track, { name: k, dir: 'H', w: 72, h: 52, radius: 999, align: 'CENTER', justify: 'CENTER', fill: on ? 'theme/surface' : null }, ctx);
    if (on) seg.effects = SWITCH_SHADOW;
    txt(seg, k, { size: 17, weight: 'xbold', token: on ? 'theme/text' : 'theme/muted' }, ctx);
  });
  return g;
}

// rows: the keys, three to a row. Defaults to the date and time pad.
function numpad(parent, ctx, rows) {
  var pad = al(parent, { name: 'Number pad', dir: 'V', gap: 10, align: 'CENTER' }, ctx);
  pad.layoutAlign = 'STRETCH';
  (rows || [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['Next', '0', 'Delete']]).forEach(function (row, i) {
    var r = al(pad, { name: 'Row ' + (i + 1), dir: 'H', gap: 10 }, ctx);
    row.forEach(function (key) {
      var word = key.length > 1 && key !== '−';
      var c = al(r, { name: key, dir: 'H', w: 124, h: 76, radius: 16, align: 'CENTER', justify: 'CENTER', fill: word ? 'theme/raised' : 'theme/surface' }, ctx);
      txt(c, key, { size: word ? 17 : 28, weight: 'xbold' }, ctx);
    });
  });
  return pad;
}

// The time zone, already set from the city, with a way to change it.
function zoneRow(parent, ctx) {
  var g = al(parent, { name: 'Time zone', dir: 'V', gap: 8 }, ctx);
  g.layoutAlign = 'STRETCH';
  txt(g, 'Time zone', { size: 14, weight: 'xbold', token: 'theme/muted' }, ctx);
  var r = al(g, { name: 'Zone', dir: 'H', gap: 14, px: 18, h: 64, radius: 14, align: 'CENTER', fill: 'theme/surface' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  icon(r, 'time', 22, 'theme/muted', ctx);
  var w = al(r, { name: 'Words', dir: 'V', gap: 0 }, ctx);
  w.layoutGrow = 1;
  txt(w, ZONE[0], { size: 18, weight: 'xbold' }, ctx);
  txt(w, ZONE[1], { size: 13, weight: 'bold', token: 'theme/muted' }, ctx);
  var c = al(r, { name: 'Change', dir: 'H', px: 16, h: 44, radius: 999, fill: 'theme/raised', align: 'CENTER' }, ctx);
  c.counterAxisSizingMode = 'FIXED';
  txt(c, 'Change', { size: 15, weight: 'xbold' }, ctx);
  return g;
}

// The date and time. settings: the page from Settings > Device, where Set automatically is the
// first row. It's on when there's internet; turning it off shows the fields and number pad.
function clockFrame(name, ctx, settings) {
  var f = screen(name, ctx, 0);
  topBar(f, settings ? 'Settings' : 'Set up openCal', true, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  if (settings) words(b.left, 'Date and time', 'With internet the clock sets itself. Turn that off to set it by hand.', ctx);
  else words(b.left, 'Set the date and time', 'Without Wi-Fi, openCal can’t set its clock. Type today’s date and the time. You can change it later in Settings.', ctx);
  space(b.left, 1, 4);
  if (settings) {
    var auto = al(b.left, { name: 'Set automatically', dir: 'H', gap: 16, px: 18, h: 64, radius: 14, align: 'CENTER', fill: 'theme/surface' }, ctx);
    stretch(auto);
    auto.counterAxisSizingMode = 'FIXED';
    var aw = txt(auto, 'Set automatically', { size: 18, weight: 'xbold' }, ctx);
    aw.layoutGrow = 1;
    var sw = al(auto, { name: 'Switch off', dir: 'H', px: 4, w: 60, h: 36, radius: 18, align: 'CENTER', justify: 'MIN', fill: 'theme/line' }, ctx);
    circle(sw, 28, 'theme/surface', ctx);
  }
  zoneRow(b.left, ctx);
  textField(b.left, 'Date', '12 / 01 / 2026', '', ctx);
  var t = al(b.left, { name: 'Time row', dir: 'H', gap: 12, align: 'MAX' }, ctx);
  stretch(t);
  var tf = textField(t, 'Time', '9:4', 'focus', ctx);
  tf.layoutGrow = 1;
  tf.layoutAlign = 'INHERIT';
  ampm(t, false, ctx);
  if (!settings) {
    space(b.left, 1, 4);
    buttons(b.left, [['Continue', 'disabled']], ctx);
  }
  b.right.counterAxisAlignItems = 'CENTER';
  numpad(b.right, ctx);
  retheme(f, ctx);
  return f;
}

// name, cities, offset
var ZONES = [
  ['Central Time', 'Chicago, Dallas, Mexico City', 'UTC−6', true],
  ['China Time', 'Shanghai, Beijing, Chongqing', 'UTC+8'],
  ['Chile Time', 'Santiago', 'UTC−3']
];

function zoneFrame(name, ctx) {
  var f = screen(name, ctx, 0);
  topBar(f, 'Set up openCal', true, ctx);
  var b = body(f, H - PY - 52 - KB_H, ctx);
  b.left.parent.counterAxisAlignItems = 'MIN';
  b.left.paddingTop = b.right.paddingTop = 28;
  words(b.left, 'Choose a time zone', 'Type a city or a zone name, then tap the one you’re in.', ctx);
  var search = al(b.right, { name: 'Search', dir: 'H', gap: 12, px: 18, h: 60, radius: 14, align: 'CENTER', fill: 'theme/surface' }, ctx);
  stretch(search);
  search.counterAxisSizingMode = 'FIXED';
  stroke(search, 'theme/accent', ctx, 2);
  search.strokeAlign = 'INSIDE';
  icon(search, 'search', 22, 'theme/muted', ctx);
  txt(search, 'ch', { size: 18, weight: 'bold' }, ctx);
  var caret = figma.createRectangle();
  caret.name = 'Caret';
  caret.resize(2, 26);
  fill(caret, 'theme/accent', ctx);
  search.appendChild(caret);
  var list = al(b.right, { name: 'Zones', dir: 'V', gap: 8 }, ctx);
  list.layoutAlign = 'STRETCH';
  ZONES.forEach(function (z) {
    var r = al(list, { name: z[0], dir: 'H', gap: 16, px: 18, h: 64, radius: 16, align: 'CENTER', fill: 'theme/surface' }, ctx);
    stretch(r);
    r.counterAxisSizingMode = 'FIXED';
    var w = al(r, { name: 'Words', dir: 'V', gap: 0 }, ctx);
    w.layoutGrow = 1;
    txt(w, z[0], { size: 18, weight: 'xbold' }, ctx);
    txt(w, z[1], { size: 13, weight: 'bold', token: 'theme/muted' }, ctx);
    txt(r, z[2], { size: 15, weight: 'xbold', token: 'theme/muted' }, ctx);
    if (z[3]) {
      var m = al(r, { name: 'Chosen', dir: 'H', w: 32, h: 32, radius: 16, align: 'CENTER', justify: 'CENTER', fill: 'theme/accent' }, ctx);
      icon(m, 'done', 20, 'theme/onAccent', ctx);
    }
  });
  keyboard(f, 'Done', ctx);
  retheme(f, ctx);
  return f;
}

// ---------- location ----------
//
// Set on first run, after Wi-Fi, and opened later from Change on Location in Settings > Device.
// A town is close enough. A place sets openCal's time zone and the Pi's, and the sunrise and
// sunset times for the Auto theme. Set automatically asks IP_SERVICE where the wall's internet
// address is, then picks the nearest town on the list that ships with openCal. Search works
// without internet. A place that isn't on the list can be typed as latitude and longitude.

var IP_SERVICE = 'ipapi.co';
var AUTO_HINT = 'From your internet address, at start up and when the wall comes back online.';

// name, region and country, coordinates
var CITIES = [
  ['Portland', 'Oregon, United States', '45.5° N, 122.7° W'],
  ['Portland', 'Maine, United States', '43.7° N, 70.3° W'],
  ['Porto', 'Portugal', '41.2° N, 8.6° W'],
  ['Port Elizabeth', 'South Africa', '34.0° S, 25.6° E']
];

function searchField(parent, value, ctx) {
  var s = al(parent, { name: 'Search', dir: 'H', gap: 12, px: 18, h: 60, radius: 14, align: 'CENTER', fill: 'theme/surface' }, ctx);
  stretch(s);
  s.counterAxisSizingMode = 'FIXED';
  stroke(s, 'theme/accent', ctx, 2);
  s.strokeAlign = 'INSIDE';
  icon(s, 'search', 22, 'theme/muted', ctx);
  if (value) txt(s, value, { size: 18, weight: 'bold' }, ctx);
  var caret = figma.createRectangle();
  caret.name = 'Caret';
  caret.resize(2, 26);
  fill(caret, 'theme/accent', ctx);
  s.appendChild(caret);
  if (!value) txt(s, 'Town or city', { size: 18, weight: 'bold', token: 'theme/muted' }, ctx);
  return s;
}

// The same switch as settings.js.
function toggle(parent, on, ctx) {
  var t = al(parent, { name: on ? 'Switch on' : 'Switch off', dir: 'H', px: 4, w: 60, h: 36, radius: 18, align: 'CENTER', justify: on ? 'MAX' : 'MIN', fill: on ? 'theme/accent' : 'theme/line' }, ctx);
  circle(t, 28, 'theme/surface', ctx);
  return t;
}

// Set automatically, as a row with its switch.
function autoRow(parent, on, ctx) {
  var r = al(parent, { name: 'Set automatically', dir: 'H', gap: 16, px: 20, py: 16, radius: 16, align: 'CENTER', fill: 'theme/surface' }, ctx);
  stretch(r);
  var w = al(r, { name: 'Words', dir: 'V', gap: 3 }, ctx);
  w.layoutGrow = 1;
  txt(w, 'Set automatically', { size: 18, weight: 'xbold' }, ctx);
  para(w, AUTO_HINT, LEFT_W - 40 - 60 - 16, { size: 14, weight: 'bold', token: 'theme/muted', lineHeight: 20 }, ctx);
  toggle(r, on, ctx);
  return r;
}

function placeCard(parent, rows, ctx) {
  var card = al(parent, { name: 'Place', dir: 'V', gap: 0, px: 12, py: 12, radius: 24, fill: 'theme/surface' }, ctx);
  card.layoutAlign = 'STRETCH';
  rows.forEach(function (p) {
    var r = al(card, { name: p[1], dir: 'H', gap: 16, px: 16, h: 76, align: 'CENTER' }, ctx);
    stretch(r);
    r.counterAxisSizingMode = 'FIXED';
    var m = al(r, { name: 'Mark', dir: 'H', w: 44, h: 44, radius: 22, fill: 'theme/raised', align: 'CENTER', justify: 'CENTER' }, ctx);
    icon(m, p[0], 22, null, ctx);
    var w = al(r, { name: 'Words', dir: 'V', gap: 0 }, ctx);
    txt(w, p[1], { size: 19, weight: 'xbold' }, ctx);
    txt(w, p[2], { size: 13, weight: 'bold', token: 'theme/muted' }, ctx);
  });
  return card;
}

var PLACE = ['place', 'Portland', 'Oregon, United States'];
var COORDS = ['list', '45.5° N, 122.7° W', 'Latitude and longitude'];
var ZONE = ['time', 'Pacific Time', 'Time zone, UTC−8'];

// Search and results share one layout: words on the left, the field and list on the right,
// the keyboard docked below. o.typed: what's in the field so far. o.first: first run, with
// Skip for now, shown when the wall is offline or the lookup failed (o.failed). In Settings the
// Set automatically switch is here, off.
function locationSearchFrame(name, ctx, o) {
  var f = screen(name, ctx, 0);
  topBar(f, o.first ? 'Set up openCal' : 'Settings', true, ctx);
  var b = body(f, H - PY - 52 - KB_H, ctx);
  b.left.parent.counterAxisAlignItems = 'MIN';
  b.left.paddingTop = b.right.paddingTop = 28;
  words(b.left, 'Set your location', 'Type your town or city. openCal sets the clock’s time zone from it and works out sunrise and sunset for the Auto theme.', ctx);
  space(b.left, 1, 4);
  if (o.first) buttons(b.left, [['Type latitude and longitude', 'secondary'], ['Skip for now', 'secondary']], ctx);
  else {
    autoRow(b.left, false, ctx);
    buttons(b.left, [['Type latitude and longitude', 'secondary']], ctx);
  }
  searchField(b.right, o.typed, ctx);
  if (o.typed) {
    var list = al(b.right, { name: 'Cities', dir: 'V', gap: 8 }, ctx);
    list.layoutAlign = 'STRETCH';
    CITIES.forEach(function (c) {
      var r = al(list, { name: c[0] + ', ' + c[1].split(',')[0], dir: 'H', gap: 16, px: 18, h: 64, radius: 16, align: 'CENTER', fill: 'theme/surface' }, ctx);
      stretch(r);
      r.counterAxisSizingMode = 'FIXED';
      icon(r, 'place', 22, 'theme/muted', ctx);
      var w = al(r, { name: 'Words', dir: 'V', gap: 0 }, ctx);
      w.layoutGrow = 1;
      txt(w, c[0], { size: 18, weight: 'xbold' }, ctx);
      txt(w, c[1], { size: 13, weight: 'bold', token: 'theme/muted' }, ctx);
      txt(r, c[2], { size: 14, weight: 'xbold', token: 'theme/muted' }, ctx);
    });
  } else if (o.failed) {
    hint(b.right, 'problem', 'Couldn’t find your location from the internet. Type your town instead.', 'theme/error', ctx, RIGHT_W);
  } else {
    hint(b.right, 'private', 'Works without internet. The list of places is on this device, and your location stays here too.', 'theme/muted', ctx, RIGHT_W);
  }
  if (!o.first && !o.typed) hint(b.right, 'list', 'Picking a town here turns Set automatically off.', 'theme/muted', ctx, RIGHT_W);
  keyboard(f, 'Search', ctx);
  retheme(f, ctx);
  return f;
}

// First run, online: the lookup starts by itself as the step opens.
function locationFindingFrame(name, ctx) {
  var f = screen(name, ctx, 0);
  topBar(f, 'Set up openCal', true, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, 'Finding your location', 'openCal is asking ' + IP_SERVICE + ' where your internet address is, then picks the nearest town on its own list. This takes a few seconds.', ctx);
  space(b.left, 1, 8);
  buttons(b.left, [['Search instead', 'secondary']], ctx);
  stepsCard(b.right, [['done', 'Connected to the internet'], ['now', 'Asking ' + IP_SERVICE], ['next', 'Picking the nearest town']], ctx);
  hint(b.right, 'private', 'Only the wall’s internet address goes to ' + IP_SERVICE + '. Nothing about your calendars or household is sent.', 'theme/muted', ctx, RIGHT_W);
  retheme(f, ctx);
  return f;
}

// o.first: first run, found by itself, Continue. Otherwise a town picked by hand in Settings.
function locationPickedFrame(name, ctx, o) {
  var f = screen(name, ctx, 0);
  topBar(f, o.first ? 'Set up openCal' : 'Settings', true, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  var text = o.first
    ? 'Found from your internet address. The clock moves to Pacific Time, and the Auto theme follows sunrise and sunset here. openCal keeps this up to date if the wall moves.'
    : 'The clock moves to Pacific Time, and the Auto theme turns dark at sunset and light at sunrise here. Save to use it.';
  words(b.left, (o.first ? 'Near ' : '') + 'Portland, Oregon', text, ctx);
  space(b.left, 1, 8);
  buttons(b.left, [[o.first ? 'Continue' : 'Save location', 'primary', 'done'], [o.first ? 'Pick another town' : 'Search again', 'secondary']], ctx);
  placeCard(b.right, [PLACE, COORDS, ZONE, ['light', 'Sunrise 7:29 AM', 'Today'], ['dark', 'Sunset 4:29 PM', 'Today']], ctx);
  retheme(f, ctx);
  return f;
}

// Settings, Set automatically on: what it found and when it last checked.
function locationAutomaticFrame(name, ctx) {
  var f = screen(name, ctx, 0);
  topBar(f, 'Settings', true, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, 'Your location', 'openCal finds the nearest town from your internet address. It changes the location and time zone only when the wall has moved more than 50 km.', ctx);
  space(b.left, 1, 4);
  autoRow(b.left, true, ctx);
  space(b.left, 1, 4);
  buttons(b.left, [['Search for a town', 'secondary', 'search']], ctx);
  placeCard(b.right, [PLACE, COORDS, ZONE, ['sync', 'Checked at 9:12 AM', 'Today, from ' + IP_SERVICE]], ctx);
  hint(b.right, 'list', 'Picking a town or typing latitude and longitude turns Set automatically off.', 'theme/muted', ctx, RIGHT_W);
  retheme(f, ctx);
  return f;
}

// For a place that isn't on the list. Decimal degrees on a number pad with minus and point.
function locationAdvancedFrame(name, ctx) {
  var f = screen(name, ctx, 0);
  topBar(f, 'Settings', true, ctx);
  var b = body(f, H - PY * 2 - 52, ctx);
  words(b.left, 'Latitude and longitude', 'For a place that isn’t on the list. Use decimal degrees. South and west start with a minus.', ctx);
  space(b.left, 1, 4);
  textField(b.left, 'Latitude', '45.52', '', ctx);
  textField(b.left, 'Longitude', '−122.6', 'focus', ctx);
  hint(b.left, 'place', 'Find them in any map app: press and hold on your home.', 'theme/muted', ctx);
  space(b.left, 1, 4);
  buttons(b.left, [['Save location', 'disabled', 'done']], ctx);
  b.right.counterAxisAlignItems = 'CENTER';
  numpad(b.right, ctx, [['1', '2', '3'], ['4', '5', '6'], ['7', '8', '9'], ['−', '0', '.'], ['Next', 'Delete']]);
  retheme(f, ctx);
  return f;
}

// ---------- run ----------

await start();
// Steps are numbered in their names, so clear every old frame before drawing.
removePrefix('Setup /');
removePrefix('Device /');

var steps = [
  ['Setup', 'wifi-list', function (n, c) { return wifiListFrame(n, c); }],
  ['Setup', 'wifi-password', wifiPasswordFrame],
  ['Setup', 'wifi-connecting', wifiConnectingFrame],
  ['Setup', 'wifi-failed', wifiFailedFrame],
  ['Setup', 'clock', function (n, c) { return clockFrame(n, c); }],
  ['Setup', 'time-zone', zoneFrame],
  ['Setup', 'location-finding', locationFindingFrame],
  ['Setup', 'location-found', function (n, c) { return locationPickedFrame(n, c, { first: true }); }],
  ['Setup', 'location-not-found', function (n, c) { return locationSearchFrame(n, c, { first: true, failed: true }); }],
  ['Setup', 'location-offline', function (n, c) { return locationSearchFrame(n, c, { first: true }); }],
  ['Device', 'wifi', function (n, c) { return wifiListFrame(n, c, true); }],
  ['Device', 'date-and-time', function (n, c) { return clockFrame(n, c, true); }],
  ['Device', 'location-automatic', locationAutomaticFrame],
  ['Device', 'location-search', function (n, c) { return locationSearchFrame(n, c, {}); }],
  ['Device', 'location-results', function (n, c) { return locationSearchFrame(n, c, { typed: 'port' }); }],
  ['Device', 'location-picked', function (n, c) { return locationPickedFrame(n, c, {}); }],
  ['Device', 'location-advanced', locationAdvancedFrame]
];
var frames = [];
var outs = [];
var count = {};
steps.forEach(function (s) {
  count[s[0]] = (count[s[0]] || 0) + 1;
  var label = s[0] + ' / ' + count[s[0]] + ' ' + s[1].replace(/-/g, ' ');
  var l = s[2](label + ', light', LIGHT_CTX);
  var d = s[2](label + ', dark', DARK_CTX);
  frames.push(l, d);
  var file = s[0].toLowerCase() + '-' + s[1];
  outs.push([l, file + '-light.png'], [d, file + '-dark.png']);
});
var saved = await exportAll(outs);
var layout = await organize();
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved, layout: layout };
