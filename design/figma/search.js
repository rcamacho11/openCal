// openCal search, at 1280 x 800 in light and dark.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js search.js --out out --file openCal
//
// Run foundations.js, week.js and details.js first: the frames are copies of the week view, and
// "found" is a copy of the event details sheet over it.
//
// The search button sits at the left of the header tools. Tapping it grows the button leftwards
// into a search pill, while the clock, date, view switch, theme and settings stay put. The
// results panel opens under the header and pushes the view below it down, and openCal's
// keyboard comes up. Results update as each letter is typed. Search matches
// an event's title, place and notes, the person and calendar it belongs to, a day or date
// ("Friday", "Dec 24", "12/24/2026"), a time ("3:30") and video calls (a Zoom, Meet or Teams
// link in the place or notes). Tapping a result closes search, moves the current view (day,
// week or month) to that event's day and opens its details sheet. Closing the sheet leaves the
// event outlined for a few seconds, so it is easy to spot.
//
// Each frame is a copy of the week view with the pill and the panel added, so the prototype's
// smart animate grows the pill and slides the week down.
//
// Frames: open, by name, by day, video calls (keyboard closed), nothing found, found (the details
// sheet open) and found closed (the event outlined).

var KB_H = 286;
var PANEL_W = W - PX * 2;

// title, person, when, place, video
var SOCCER = [
  ['Coming up', [
    ['Soccer practice', 'Leo', 'Today, 3:30 PM', 'Riverside Park'],
    ['Soccer practice', 'Leo', 'Wed, Dec 2, 3:30 PM', 'Riverside Park'],
    ['Soccer practice', 'Leo', 'Tue, Dec 8, 3:30 PM', 'Riverside Park']
  ]],
  ['Earlier', [
    ['Soccer game', 'Leo', 'Sun, Nov 29, 2:00 PM', 'Riverside Park']
  ]]
];
var FRIDAY = [
  ['On this day', [
    ['Grandma visiting', 'Family', 'Fri, Dec 4, all day', ''],
    ['Movie night', 'Family', 'Fri, Dec 4, 7:00 PM', '']
  ]]
];
var VIDEO = [
  ['Coming up', [
    ['Team call', 'Jordan', 'Today, 10:00 AM', '', true],
    ['Parent teacher night', 'Jordan', 'Thu, Dec 3, 6:30 PM', 'Lincoln School', true],
    ['Team call', 'Jordan', 'Tue, Dec 8, 10:00 AM', '', true],
    ['Call with Grandma', 'Family', 'Sun, Dec 13, 4:00 PM', '', true]
  ]],
  ['Earlier', [
    ['Team call', 'Jordan', 'Tue, Nov 24, 10:00 AM', '', true],
    ['Book club', 'Jordan', 'Mon, Nov 23, 7:30 PM', '', true]
  ]]
];
var TRY = ['soccer', 'Maya', 'Friday', 'Dec 24', '3:30', 'video call', 'karate'];

// ---------- keyboard (the same layers as the event editor) ----------

function keyRows(layer, action, inner) {
  var k = (inner - 9 * 8) / 10;
  var wide = (inner - 7 * k - 8 * 8) / 2;
  var bottomSpace = inner - 2 * wide - 2 * k - 4 * 8;
  function keys(s) { return s.split(' ').map(function (c) { return [c]; }); }
  return [keys('q w e r t y u i o p'), keys('a s d f g h j k l'),
    [['Shift', wide]].concat(keys('z x c v b n m'), [['Delete', wide]]),
    [['123', wide], [','], ['Space', bottomSpace], ['.'], [action, wide, true]]].map(function (r) { return { row: r, k: k }; });
}

function keyboard(frame, ctx) {
  var inner = W - 48;
  var kb = al(frame, { name: 'Keyboard: letters', dir: 'V', gap: 8, px: 24, py: 20, w: W, h: KB_H, fill: 'theme/raised' }, ctx);
  kb.topLeftRadius = kb.topRightRadius = 24;
  kb.layoutPositioning = 'ABSOLUTE';
  kb.x = 0;
  kb.y = H - KB_H;
  keyRows('letters', 'Done', inner).forEach(function (spec, i) {
    var r = al(kb, { name: 'Row ' + (i + 1), dir: 'H', gap: 8, w: inner, h: 54, justify: 'CENTER' }, ctx);
    spec.row.forEach(function (key) {
      var accent = !!key[2];
      var word = key[0].length > 1;
      var c = al(r, { name: key[0], dir: 'H', w: key[1] || spec.k, h: 54, radius: 12, align: 'CENTER', justify: 'CENTER', fill: accent ? 'theme/accent' : (word ? 'theme/line' : 'theme/surface') }, ctx);
      if (key[0] === 'Space') return;
      txt(c, key[0], { size: word ? 16 : 22, weight: word ? 'xbold' : 'bold', token: accent ? 'theme/onAccent' : 'theme/text' }, ctx);
    });
  });
  return kb;
}

// ---------- pieces ----------

// The search button grown into a pill: icon, the words typed, and a close button at its end.
// It keeps the button's name and place, so smart animate grows it from the button.
function searchPill(query, ctx) {
  var pill = al(null, { name: 'Search', dir: 'H', gap: 12, h: 52, radius: 26, align: 'CENTER', fill: 'theme/surface' }, ctx);
  pill.paddingLeft = 18;
  pill.paddingRight = 8;
  pill.counterAxisSizingMode = 'FIXED';
  stroke(pill, 'theme/accent', ctx, 2);
  pill.strokeAlign = 'INSIDE';
  icon(pill, 'search', 22, 'theme/muted', ctx);
  var line = al(pill, { name: 'Text', dir: 'H', gap: 1, align: 'CENTER' }, ctx);
  line.layoutGrow = 1;
  if (query) txt(line, query, { size: 18, weight: 'bold' }, ctx);
  var c = figma.createRectangle();
  c.name = 'Caret';
  c.resize(2, 24);
  fill(c, 'theme/accent', ctx);
  line.appendChild(c);
  if (!query) clip(txt(line, 'Search events, people, places', { size: 18, weight: 'bold', token: 'theme/muted' }, ctx), 1);
  var close = al(pill, { name: 'Close search', dir: 'H', w: 36, h: 36, radius: 18, align: 'CENTER', justify: 'CENTER', fill: 'theme/raised' }, ctx);
  icon(close, 'close', 18, null, ctx);
  return pill;
}

function panel(height, ctx) {
  var p = al(null, { name: 'Results', dir: 'V', gap: 2, px: 12, py: 12, w: PANEL_W, h: height, radius: 20, fill: 'theme/surface' }, ctx);
  p.clipsContent = true;
  return p;
}

function groupLabel(parent, str, ctx) {
  var l = al(parent, { name: str, dir: 'H', px: 12, h: 32, align: 'CENTER' }, ctx);
  txt(l, str, { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
  return l;
}

function videoChip(parent, ctx) {
  var c = al(parent, { name: 'Video call', dir: 'H', gap: 8, px: 12, h: 32, radius: 999, align: 'CENTER', fill: 'theme/raised' }, ctx);
  c.counterAxisSizingMode = 'FIXED';
  icon(c, 'video', 18, 'theme/text', ctx);
  txt(c, 'Video call', { size: 13, weight: 'xbold' }, ctx);
  return c;
}

// One event: person bubble, title and when, then the place and a video call chip on the right.
function resultRow(parent, e, ctx) {
  var r = al(parent, { name: e[0] + ', ' + e[2].replace(/, \d.*$|, all day$/, ''), dir: 'H', gap: 16, px: 12, h: 64, radius: 14, align: 'CENTER' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  bubble(r, e[1], 40, false, ctx);
  var words = al(r, { name: 'Words', dir: 'V', gap: 2 }, ctx);
  words.layoutGrow = 1;
  clip(txt(words, e[0], { size: 17, weight: 'xbold' }, ctx), 1);
  txt(words, e[2], { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  if (e[3]) {
    var place = al(r, { name: 'Place', dir: 'H', gap: 6, align: 'CENTER' }, ctx);
    icon(place, 'place', 18, 'theme/muted', ctx);
    txt(place, e[3], { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  }
  if (e[4]) videoChip(r, ctx);
  return r;
}

// For a day or date: a row that opens that day, above its events.
function goToDay(parent, day, ctx) {
  var r = al(parent, { name: 'Go to ' + day, dir: 'H', gap: 16, px: 12, h: 64, radius: 14, align: 'CENTER', fill: 'theme/today' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  var c = al(r, { name: 'Icon', dir: 'H', w: 40, h: 40, radius: 20, align: 'CENTER', justify: 'CENTER', fill: 'theme/accent' }, ctx);
  icon(c, 'today', 22, 'theme/onAccent', ctx);
  var words = al(r, { name: 'Words', dir: 'V', gap: 2 }, ctx);
  words.layoutGrow = 1;
  txt(words, day, { size: 17, weight: 'xbold' }, ctx);
  txt(words, 'Go to this day', { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  return r;
}

function results(p, groups, ctx) {
  groups.forEach(function (g) {
    groupLabel(p, g[0], ctx);
    g[1].forEach(function (e) { resultRow(p, e, ctx); });
  });
}

// Before typing: what search understands, as examples that fill the field when tapped.
function hints(p, ctx) {
  p.paddingLeft = p.paddingRight = 24;
  p.paddingTop = 24;
  p.itemSpacing = 16;
  txt(p, 'Type a name, place, person, day, date or time.', { size: 18, weight: 'xbold' }, ctx);
  var row = al(p, { name: 'Try', dir: 'H', gap: 10, align: 'CENTER' }, ctx);
  TRY.forEach(function (t) {
    var c = al(row, { name: t, dir: 'H', px: 18, h: 48, radius: 999, align: 'CENTER', fill: 'theme/raised' }, ctx);
    c.counterAxisSizingMode = 'FIXED';
    txt(c, t, { size: 16, weight: 'bold' }, ctx);
  });
}

function nothing(p, query, ctx) {
  p.paddingLeft = p.paddingRight = 24;
  p.paddingTop = 24;
  p.itemSpacing = 8;
  txt(p, 'No events match “' + query + '”', { size: 18, weight: 'xbold' }, ctx);
  txt(p, 'Check the spelling, or try a person, a place or a day.', { size: 16, token: 'theme/muted' }, ctx);
}

// ---------- frames ----------

// A copy of the week view with the pill in the header and the results under it. The toolbar and
// the week keep their size and move down, so whatever is past the bottom (or under the
// keyboard) is cut off.
function searchFrame(name, weekName, ctx, query, fillPanel, keys) {
  removeNode(name);
  var week = findScreen(weekName);
  if (!week) throw new Error('No frame "' + weekName + '". Run week.js first.');
  var f = week.clone();
  f.name = name;
  figma.currentPage.appendChild(f);

  var tools = f.findOne(function (n) { return n.name === 'View, theme, settings'; });
  var button = tools.findOne(function (n) { return n.name === 'Search'; });
  var pill = searchPill(query, ctx);
  tools.insertChild(0, pill);
  button.remove();
  tools.layoutGrow = 1;
  pill.layoutGrow = 1;
  var head = tools.parent;
  head.primaryAxisAlignItems = 'MIN';
  head.itemSpacing = 24;

  var grid = f.findOne(function (n) { return n.name === 'Week'; });
  var gridH = grid.height;
  grid.layoutGrow = 0;
  grid.resize(grid.width, gridH);

  var top = PY + head.height + 16;
  var height = keys ? H - KB_H - 16 - top : 380;
  var p = panel(height, ctx);
  f.insertChild(1, p);
  fillPanel(p);
  if (keys) keyboard(f, ctx);
  retheme(f, ctx);
  return f;
}

// After picking today's soccer practice: its details sheet, over the week moved to its day.
function foundFrame(name, detailsName) {
  removeNode(name);
  var details = findScreen(detailsName);
  if (!details) throw new Error('No frame "' + detailsName + '". Run details.js first.');
  var f = details.clone();
  f.name = name;
  figma.currentPage.appendChild(f);
  return f;
}

// The sheet closed: the event is outlined in accent for a few seconds, then the outline fades.
function outlinedFrame(name, weekName, ctx) {
  removeNode(name);
  var week = findScreen(weekName);
  if (!week) throw new Error('No frame "' + weekName + '". Run week.js first.');
  var f = week.clone();
  f.name = name;
  figma.currentPage.appendChild(f);
  var col = f.findOne(function (n) { return n.name === 'TUE 1'; });
  var card = col.findOne(function (n) { return n.name === 'Soccer practice'; });
  stroke(card, 'theme/accent', ctx, 3);
  card.strokeAlign = 'OUTSIDE';
  return f;
}

// ---------- run ----------

await start();
removePrefix('Search /');

function weekOf(c) { return c.dark ? 'Main view / 1 week, dark' : 'Main view / 1 week, light'; }
var steps = [
  ['open', function (n, c) { return searchFrame(n, weekOf(c), c, '', function (p) { hints(p, c); }, true); }],
  ['by-name', function (n, c) { return searchFrame(n, weekOf(c), c, 'soccer', function (p) { results(p, SOCCER, c); }, true); }],
  ['by-day', function (n, c) {
    return searchFrame(n, weekOf(c), c, 'friday', function (p) { goToDay(p, 'Friday, December 4', c); results(p, FRIDAY, c); }, true);
  }],
  ['video-calls', function (n, c) { return searchFrame(n, weekOf(c), c, 'video call', function (p) { results(p, VIDEO, c); }, false); }],
  ['nothing-found', function (n, c) { return searchFrame(n, weekOf(c), c, 'karate', function (p) { nothing(p, 'karate', c); }, true); }],
  ['found', function (n, c) { return foundFrame(n, c.dark ? 'Event details / 1 editable, dark' : 'Event details / 1 editable, light'); }],
  ['found-closed', function (n, c) { return outlinedFrame(n, weekOf(c), c); }]
];
var frames = [];
var outs = [];
steps.forEach(function (s, i) {
  var label = 'Search / ' + (i + 1) + ' ' + s[0].replace(/-/g, ' ');
  var l = s[1](label + ', light', LIGHT_CTX);
  var d = s[1](label + ', dark', DARK_CTX);
  frames.push(l, d);
  outs.push([l, 'search-' + s[0] + '-light.png'], [d, 'search-' + s[0] + '-dark.png']);
});
var saved = await exportAll(outs);
var layout = await organize();
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved, layout: layout };
