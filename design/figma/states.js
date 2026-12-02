// openCal main screen problems: offline, and one calendar that can't be reached, in light and dark.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js states.js --out out --file openCal
//
// The main screen never covers the calendar with an error. The last events stay where they are,
// and the sync status under the date says what is wrong:
//   Offline        warning dot, and how old the events on screen are. Nothing to tap.
//   One calendar   error dot, the calendar's name, and a chevron. Tapping the date and status opens
//                  Settings on that calendar's person, where the row says what to do next.
// When the wall is offline every calendar fails, so Offline wins and no calendar is named.
// First run lives in splash.js, save failed in editor.js and reconnect needed in settings.js.

var RANGE = 'Nov 29 to Dec 5, 2026';

// token, words, tappable, label on the words board
var OFFLINE = ['theme/warning', 'Offline. Showing events from 9:12 AM', false, 'Offline'];
var ONE_ERROR = ['theme/error', 'Could not reach Soccer club', true, 'One calendar'];
var WORDS = [
  OFFLINE,
  ONE_ERROR,
  ['theme/error', 'Could not reach 2 calendars', true, 'Two or more'],
  ['theme/error', 'Alex’s Proton needs reconnecting', true, 'Reconnect needed'],
  ['theme/success', 'Synced 2 min ago', false, 'Back to normal']
];

// The same week as week.js. weekday, date, today, all-day [title, person], events, "+N more"
var DAYS = [
  ['SUN', '29', false, [], [['11:00 AM', 'Brunch at Nana’s', 'Family', ''], ['2:00 PM', 'Soccer game', 'Leo', 'Riverside Park']], 0],
  ['MON', '30', false, [], [['8:15 AM', 'School drop-off', 'Jordan', ''], ['3:30 PM', 'Dentist', 'Maya', 'Smile Dental'],
    ['5:00 PM', 'Piano lesson', 'Leo', 'Music House'], ['7:30 PM', 'Book club', 'Jordan', 'Library']], 0],
  ['TUE', '1', true, [], [['7:30 AM', 'Gym', 'Alex', '', true], ['10:00 AM', 'Team call', 'Jordan', ''],
    ['12:30 PM', 'Lunch with Sam', 'Alex', 'Cafe Rosa'], ['3:30 PM', 'Soccer practice', 'Leo', 'Riverside Park'],
    ['6:00 PM', 'Pizza night', 'Family', '']], 0],
  ['WED', '2', false, [['Grandma visiting', 'Family']], [['8:00 AM', 'Vet checkup', 'Alex', 'Oak Street Vet'],
    ['11:30 AM', 'Haircut', 'Maya', 'Studio 9'], ['3:30 PM', 'Soccer practice', 'Leo', 'Riverside Park'],
    ['4:00 PM', 'Swim lesson', 'Maya', 'Aquatic Center'], ['5:30 PM', 'Grocery run', 'Jordan', '']], 2],
  ['THU', '3', false, [['Grandma visiting', 'Family']], [['6:30 PM', 'Parent teacher night', 'Jordan', 'Lincoln School']], 0],
  ['FRI', '4', false, [['Grandma visiting', 'Family']], [['7:00 PM', 'Movie night', 'Family', '']], 0],
  ['SAT', '5', false, [], [], 0]
];

async function loadDayHeaders() {
  var want = ['Day header', 'Day header / today'];
  figma.root.findAll(function (n) { return n.type === 'COMPONENT' && want.indexOf(n.name) >= 0; })
    .forEach(function (c) { COMP[c.name] = c; });
  if (!COMP['Day header'] || !COMP['Day header / today']) throw new Error('Missing day headers. Run foundations.js first.');
}

// ---------- the week grid (as in week.js) ----------

function allDayPill(parent, a, ctx) {
  var p = al(parent, { name: 'All-day: ' + a[0], dir: 'H', px: 12, py: 6, radius: 999, fill: 'person/' + personKey(a[1]) }, ctx);
  stretch(p);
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
  stretch(row);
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
  space(col, 1, 4);
  d[3].forEach(function (a) { allDayPill(col, a, ctx); });
  d[4].forEach(function (e) { eventCard(col, e, ctx); });
  if (d[5]) {
    var more = COMP['More chip'].createInstance();
    setText(more, '+' + d[5] + ' more');
    col.appendChild(more);
  }
  if (!d[3].length && !d[4].length) txt(col, 'Nothing planned', { size: 13, weight: 'bold', token: 'theme/muted', align: 'CENTER' }, ctx).name = 'Empty';
}

function weekGrid(parent, ctx) {
  var g = al(parent, { name: 'Week', dir: 'H', gap: 10 }, ctx);
  g.layoutAlign = 'STRETCH';
  g.layoutGrow = 1;
  g.primaryAxisSizingMode = 'FIXED';
  g.counterAxisSizingMode = 'FIXED';
  DAYS.forEach(function (d) { dayColumn(g, d, ctx); });
}

// ---------- the status ----------

// A tappable status ends in a chevron, and the date and status together become one 52 px tall
// target, so a thumb doesn't have to find a 14 px line.
function markTappable(block, ctx) {
  var st = block.findOne(function (n) { return n.name === 'Sync status'; });
  icon(st, 'forward', 16, 'theme/muted', ctx);
  var target = block.findOne(function (n) { return n.name === 'Date and sync'; });
  target.name = 'Date and sync (opens settings)';
  target.minHeight = 52;
  target.primaryAxisAlignItems = 'CENTER';
}

function mainFrame(name, s, ctx) {
  var f = screen(name, ctx);
  var hd = header(f, s, 'Week', ctx);
  if (s[2]) markTappable(hd, ctx);
  toolbar(f, RANGE, ctx);
  weekGrid(f, ctx);
  retheme(f, ctx);
  return f;
}

// Every status the header can show when something is wrong, with the rule for each.
var RULES = {
  'Offline': 'The wall can’t reach the internet. Events stay as they were at that time.',
  'One calendar': 'Tap to open Settings on that calendar. Its events stay on screen.',
  'Two or more': 'Tap to open Settings on the first person with a problem.',
  'Reconnect needed': 'Tap to open Settings, where the banner has Reconnect.',
  'Back to normal': 'The next good sync clears the problem. No message about it.'
};

function wordsBoard(name, title, ctx) {
  removeNode(name);
  var b = al(null, { name: name, dir: 'V', gap: 20, px: 48, py: 40, w: W, fill: 'theme/background' }, ctx);
  figma.currentPage.appendChild(b);
  setMode(b, ctx);
  txt(b, title, { size: 30, weight: 'xbold' }, ctx);
  para(b, 'The status under the date is the only place a problem shows on the main screen. Offline wins over everything else, since every calendar fails with it.', W - 96, { size: 15, token: 'theme/muted', lineHeight: 22 }, ctx);
  WORDS.forEach(function (s) {
    var row = al(b, { name: s[3], dir: 'H', gap: 24, align: 'CENTER' }, ctx);
    var label = txt(row, s[3], { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
    label.textAutoResize = 'HEIGHT';
    label.resize(130, label.height);
    var block = clockBlock(row, s, ctx);
    if (s[2]) markTappable(block, ctx);
    block.layoutAlign = 'INHERIT';
    var holder = al(row, { name: 'Block', dir: 'H', w: 560 }, ctx);
    holder.appendChild(block);
    para(row, RULES[s[3]], 380, { size: 14, weight: 'bold', token: 'theme/muted', lineHeight: 20 }, ctx);
  });
  retheme(b, ctx);
  return b;
}

// ---------- run ----------

await start();
await loadDayHeaders();
figma.currentPage.children.filter(function (n) { return n.name.indexOf('Main screen /') === 0; }).forEach(function (n) { n.remove(); });

var frames = [
  mainFrame('Main screen / offline, light', OFFLINE, LIGHT_CTX),
  mainFrame('Main screen / offline, dark', OFFLINE, DARK_CTX),
  mainFrame('Main screen / calendar error, light', ONE_ERROR, LIGHT_CTX),
  mainFrame('Main screen / calendar error, dark', ONE_ERROR, DARK_CTX),
  wordsBoard('Main screen / problem words, light', 'Problems on the main screen, light', LIGHT_CTX),
  wordsBoard('Main screen / problem words, dark', 'Problems on the main screen, dark', DARK_CTX)
];
place(frames, bottomOfOthers('Main screen /'));
var saved = await exportAll([
  [frames[0], 'main-offline-light.png'], [frames[1], 'main-offline-dark.png'],
  [frames[2], 'main-calendar-error-light.png'], [frames[3], 'main-calendar-error-dark.png'],
  [frames[4], 'main-problem-words-light.png'], [frames[5], 'main-problem-words-dark.png']
]);
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved };
