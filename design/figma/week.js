// openCal week view: the main screen at 1280 x 800 in light and dark, and the header in each sync state.
// Run from this folder, with lib.js first:
//   node ../../../figma-agent-bridge-master/run.js lib.js week.js --out out --file openCal
//
// Run foundations.js first. This script reuses its theme variables, its icons and some of its
// symbols (day header, more chip, view switch, person bubble), so a change there shows up here.
// The header, toolbar and people bar come from lib.js, like every other main screen.

var RANGE = 'Nov 29 to Dec 5, 2026';

// token, words. The first one is what the main frames show.
var SYNC = [
  ['theme/success', 'Synced 2 min ago', 'Synced'],
  ['theme/muted', 'Syncing…', 'Syncing'],
  ['theme/warning', 'Last sync 3 hours ago', 'Late'],
  ['theme/warning', 'Offline', 'Offline'],
  ['theme/error', 'Could not reach calendar', 'Error']
];

// weekday, date, today, all-day [title, person], events [time, title, person, place, past], "+N more"
var DAYS = [
  ['SUN', '29', false, [], [
    ['11:00 AM', 'Brunch at Nana’s', 'Family', ''],
    ['2:00 PM', 'Soccer game', 'Leo', 'Riverside Park']
  ], 0],
  ['MON', '30', false, [], [
    ['8:15 AM', 'School drop-off', 'Jordan', ''],
    ['3:30 PM', 'Dentist', 'Maya', 'Smile Dental'],
    ['5:00 PM', 'Piano lesson', 'Leo', 'Music House'],
    ['7:30 PM', 'Book club', 'Jordan', 'Library']
  ], 0],
  ['TUE', '1', true, [], [
    ['7:30 AM', 'Gym', 'Alex', '', true],
    ['10:00 AM', 'Team call', 'Jordan', ''],
    ['12:30 PM', 'Lunch with Sam', 'Alex', 'Cafe Rosa'],
    ['3:30 PM', 'Soccer practice', 'Leo', 'Riverside Park'],
    ['6:00 PM', 'Pizza night', 'Family', '']
  ], 0],
  ['WED', '2', false, [['Grandma visiting', 'Family']], [
    ['8:00 AM', 'Vet checkup', 'Alex', 'Oak Street Vet'],
    ['11:30 AM', 'Haircut', 'Maya', 'Studio 9'],
    ['3:30 PM', 'Soccer practice', 'Leo', 'Riverside Park'],
    ['4:00 PM', 'Swim lesson', 'Maya', 'Aquatic Center'],
    ['5:30 PM', 'Grocery run', 'Jordan', '']
  ], 2],
  ['THU', '3', false, [['Grandma visiting', 'Family']], [
    ['6:30 PM', 'Parent teacher night', 'Jordan', 'Lincoln School']
  ], 0],
  ['FRI', '4', false, [['Grandma visiting', 'Family']], [
    ['7:00 PM', 'Movie night', 'Family', '']
  ], 0],
  ['SAT', '5', false, [], [], 0]
];

// ---------- pieces ----------

function allDayPill(parent, a, ctx) {
  var p = al(parent, { name: 'All-day: ' + a[0], dir: 'H', px: 12, py: 6, radius: 999, fill: 'person/' + personKey(a[1]) }, ctx);
  p.layoutAlign = 'STRETCH';
  p.primaryAxisSizingMode = 'FIXED';
  var t = txt(p, a[0], { size: 14, weight: 'xbold', token: 'theme/onAccent' }, ctx);
  t.layoutGrow = 1;
  t.textAutoResize = 'HEIGHT';
  t.textTruncation = 'ENDING';
  t.maxLines = 1;
}

function eventCard(parent, e, ctx) {
  var key = personKey(e[2]);
  var c = al(parent, { name: e[1], dir: 'V', gap: 2, px: 10, py: 9, radius: 14, fill: 'person/' + key + '-tint' }, ctx);
  c.layoutAlign = 'STRETCH';
  txt(c, e[0], { size: 12, weight: 'xbold', token: 'theme/muted' }, ctx);
  var row = al(c, { name: 'Title', dir: 'H', gap: 6, align: 'MIN' }, ctx);
  row.layoutAlign = 'STRETCH';
  row.primaryAxisSizingMode = 'FIXED';
  var dot = al(row, { name: 'Dot', dir: 'H', w: 8, h: 20, align: 'CENTER' }, ctx);
  circle(dot, 8, 'person/' + key, ctx);
  var t = txt(row, e[1], { size: 15, weight: 'bold' }, ctx);
  t.layoutGrow = 1;
  t.textAutoResize = 'HEIGHT';
  t.textTruncation = 'ENDING';
  t.maxLines = 2;
  if (e[3]) clip(txt(c, e[3], { size: 13, weight: 'bold', token: 'theme/muted' }, ctx), 1);
  if (e[4]) c.opacity = 0.6;
}

function dayColumn(parent, d, ctx) {
  var col = al(parent, { name: d[0] + ' ' + d[1], dir: 'V', gap: 6, px: 8, py: 12, radius: 20, fill: d[2] ? 'theme/today' : 'theme/surface', align: 'CENTER' }, ctx);
  grow(col);
  col.primaryAxisSizingMode = 'FIXED';
  col.clipsContent = true;
  var head = COMP[d[2] ? 'Day header / today' : 'Day header'].createInstance();
  col.appendChild(head);
  var texts = head.findAll(function (n) { return n.type === 'TEXT'; });
  texts[0].characters = d[0];
  texts[1].characters = d[1];
  var space = figma.createFrame();
  space.name = 'Space';
  space.fills = [];
  space.resize(1, 4);
  col.appendChild(space);
  d[3].forEach(function (a) { allDayPill(col, a, ctx); });
  d[4].forEach(function (e) { eventCard(col, e, ctx); });
  if (d[5]) {
    var more = COMP['More chip'].createInstance();
    setText(more, '+' + d[5] + ' more');
    col.appendChild(more);
  }
  if (!d[3].length && !d[4].length) {
    var empty = txt(col, 'Nothing planned', { size: 13, weight: 'bold', token: 'theme/muted', align: 'CENTER' }, ctx);
    empty.name = 'Empty';
  }
}

function weekGrid(parent, ctx) {
  var g = al(parent, { name: 'Week', dir: 'H', gap: 10 }, ctx);
  g.layoutAlign = 'STRETCH';
  g.layoutGrow = 1;
  g.primaryAxisSizingMode = 'FIXED';
  g.counterAxisSizingMode = 'FIXED';
  DAYS.forEach(function (d) { dayColumn(g, d, ctx); });
}

function weekFrame(name, ctx) {
  removeNode(name);
  var f = al(null, { name: name, dir: 'V', gap: 16, w: W, h: H, fill: 'theme/background' }, ctx);
  f.paddingLeft = f.paddingRight = PX;
  f.paddingTop = f.paddingBottom = PY;
  f.clipsContent = true;
  figma.currentPage.appendChild(f);
  setMode(f, ctx);
  header(f, SYNC[0], 'Week', ctx);
  toolbar(f, RANGE, ctx);
  weekGrid(f, ctx);
  retheme(f, ctx);
  return f;
}

// The header's left side in every sync state, so the states can be checked side by side.
function syncBoard(name, title, ctx) {
  removeNode(name);
  var b = al(null, { name: name, dir: 'V', gap: 20, px: 48, py: 40, w: W, fill: 'theme/background' }, ctx);
  b.primaryAxisSizingMode = 'AUTO';
  figma.currentPage.appendChild(b);
  setMode(b, ctx);
  txt(b, title, { size: 30, weight: 'xbold' }, ctx);
  txt(b, 'The status sits under the date. The dot never moves or pulses, and the words always say what is going on.', { size: 15, token: 'theme/muted' }, ctx);
  SYNC.forEach(function (s) {
    var row = al(b, { name: s[2], dir: 'H', gap: 24, align: 'CENTER' }, ctx);
    var label = txt(row, s[2], { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
    label.textAutoResize = 'HEIGHT';
    label.resize(120, label.height);
    clockBlock(row, s, ctx);
  });
  retheme(b, ctx);
  return b;
}

// ---------- run ----------

await start();

var light = weekFrame('Main view / 1 week, light', LIGHT_CTX);
var dark = weekFrame('Main view / 1 week, dark', DARK_CTX);
var syncL = syncBoard('Main view / 5 sync states, light', 'Sync states, light', LIGHT_CTX);
var syncD = syncBoard('Main view / 5 sync states, dark', 'Sync states, dark', DARK_CTX);

var saved = await exportAll([[light, 'week-light.png'], [dark, 'week-dark.png'], [syncL, 'week-sync-light.png'], [syncD, 'week-sync-dark.png']]);
var layout = await organize();
figma.viewport.scrollAndZoomIntoView([light, dark, syncL, syncD]);
return { page: PAGE, separateDarkCollection: !DARK_MODE, font: F.family, exported: saved.length, layout: layout };
