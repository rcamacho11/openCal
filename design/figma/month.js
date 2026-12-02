// openCal month view: a 6 week grid at 1280 x 800 in light and dark.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js month.js --out out --file openCal
//
// December 2026, with the week starting on Sunday like the week view. Tuesday the 1st is today.
// Each day shows up to two lines. A busier day puts "+N more" beside its number, so the two
// lines stay events. Days from November and January are muted. Tapping a day opens its week,
// and tapping "+N more" opens that day (docs/ui-ux.md, Interaction).

var TITLE = 'December 2026';
var WEEKDAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
var ROW_GAP = 8;
var COL_GAP = 10;
var LINES = 2;

// The 42 days on the grid: Sunday Nov 29 to Saturday Jan 9.
// Items are [title, person, allDay], all-day first, then timed in start order.
// A multi-day event repeats on each of its days.
var ITEMS = {
  'Nov 29': [['Brunch at Nana’s', 'Family'], ['Soccer game', 'Leo']],
  'Nov 30': [['School drop-off', 'Jordan'], ['Dentist', 'Maya'], ['Piano lesson', 'Leo'], ['Book club', 'Jordan']],
  'Dec 1': [['Gym', 'Alex'], ['Team call', 'Jordan'], ['Lunch with Sam', 'Alex'], ['Soccer practice', 'Leo'], ['Pizza night', 'Family']],
  'Dec 2': [['Grandma visiting', 'Family', true], ['Vet checkup', 'Alex'], ['Haircut', 'Maya'], ['Soccer practice', 'Leo'], ['Swim lesson', 'Maya'], ['Grocery run', 'Jordan']],
  'Dec 3': [['Grandma visiting', 'Family', true], ['Parent teacher night', 'Jordan']],
  'Dec 4': [['Grandma visiting', 'Family', true], ['Movie night', 'Family']],
  'Dec 7': [['Piano lesson', 'Leo']],
  'Dec 8': [['Soccer practice', 'Leo']],
  'Dec 9': [['Swim lesson', 'Maya'], ['Soccer practice', 'Leo']],
  'Dec 10': [['Winter concert', 'Maya']],
  'Dec 11': [['Date night', 'Alex']],
  'Dec 12': [['Leo’s birthday', 'Leo', true], ['Party at the park', 'Family']],
  'Dec 14': [['Work trip to Denver', 'Alex', true], ['Piano lesson', 'Leo']],
  'Dec 15': [['Work trip to Denver', 'Alex', true], ['Soccer practice', 'Leo']],
  'Dec 16': [['Work trip to Denver', 'Alex', true], ['Swim lesson', 'Maya'], ['Soccer practice', 'Leo']],
  'Dec 18': [['Last day of school', 'Maya', true], ['Holiday party', 'Jordan']],
  'Dec 19': [['Tree farm', 'Family']],
  'Dec 21': [['Dentist', 'Leo']],
  'Dec 23': [['Bake cookies', 'Family']],
  'Dec 24': [['Christmas Eve dinner', 'Family']],
  'Dec 25': [['Christmas', 'Family', true]],
  'Dec 27': [['Book club', 'Jordan']],
  'Dec 29': [['Ice skating', 'Maya']],
  'Dec 31': [['New Year’s Eve party', 'Family']],
  'Jan 1': [['New Year’s Day', 'Family', true]],
  'Jan 4': [['Back to school', 'Maya', true], ['Piano lesson', 'Leo']],
  'Jan 6': [['Swim lesson', 'Maya']],
  'Jan 8': [['Gym', 'Alex']]
};

function gridDays() {
  var out = [];
  var spans = [['Nov', 29, 30, false], ['Dec', 1, 31, true], ['Jan', 1, 9, false]];
  spans.forEach(function (s) {
    for (var d = s[1]; d <= s[2]; d++) {
      var key = s[0] + ' ' + d;
      out.push({ key: key, num: String(d), inMonth: s[3], today: key === 'Dec 1', items: ITEMS[key] || [] });
    }
  });
  return out;
}

// One line in a day: a solid pill for all-day, a tint row with a dot for timed events.
function monthItem(parent, it, ctx) {
  var key = personKey(it[1]);
  var allDay = !!it[2];
  var r = al(parent, { name: (allDay ? 'All-day: ' : '') + it[0], dir: 'H', gap: 6, px: allDay ? 10 : 8, h: 22, radius: allDay ? 999 : 8, align: 'CENTER', fill: allDay ? 'person/' + key : 'person/' + key + '-tint' }, ctx);
  stretch(r);
  if (!allDay) circle(r, 8, 'person/' + key, ctx);
  var t = txt(r, it[0], { size: 14, weight: allDay ? 'xbold' : 'bold', token: allDay ? 'theme/onAccent' : 'theme/text' }, ctx);
  t.layoutGrow = 1;
  t.textAutoResize = 'HEIGHT';
  t.textTruncation = 'ENDING';
  t.maxLines = 1;
  return r;
}

function dayCell(parent, d, ctx) {
  var cell = al(parent, { name: d.key, dir: 'V', gap: 4, px: 8, py: 6, radius: 14, fill: d.today ? 'theme/today' : (d.inMonth ? 'theme/surface' : null) }, ctx);
  grow(cell);
  cell.primaryAxisSizingMode = 'FIXED';
  cell.clipsContent = true;

  // Top row: the date on the left, "+N more" on the right when the day overflows.
  var top = al(cell, { name: 'Date row', dir: 'H', h: 30, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(top);
  top.counterAxisSizingMode = 'FIXED';
  var num;
  if (d.today) {
    num = al(top, { name: 'Date', dir: 'H', w: 30, h: 30, radius: 15, fill: 'theme/accent', align: 'CENTER', justify: 'CENTER' }, ctx);
    txt(num, d.num, { size: 18, weight: 'xbold', token: 'theme/onAccent' }, ctx);
  } else {
    num = al(top, { name: 'Date', dir: 'H', h: 30, px: 4, align: 'CENTER' }, ctx);
    txt(num, d.num, { size: 18, weight: 'xbold', token: d.inMonth ? 'theme/text' : 'theme/muted' }, ctx);
  }
  var extra = d.items.length - LINES;
  if (extra > 0) {
    var more = COMP['More chip'].createInstance();
    setText(more, '+' + extra + ' more');
    top.appendChild(more);
  }

  var list = al(cell, { name: 'Events', dir: 'V', gap: 3 }, ctx);
  stretch(list);
  d.items.slice(0, LINES).forEach(function (it) { monthItem(list, it, ctx); });
  if (!d.inMonth) list.opacity = 0.6;
  return cell;
}

function monthGrid(parent, height, ctx) {
  var g = al(parent, { name: 'Month', dir: 'V', gap: ROW_GAP, h: height }, ctx);
  stretch(g);
  g.counterAxisSizingMode = 'FIXED';
  g.layoutAlign = 'STRETCH';

  var names = al(g, { name: 'Weekdays', dir: 'H', gap: COL_GAP }, ctx);
  stretch(names);
  WEEKDAYS.forEach(function (w) {
    var c = al(names, { name: w, dir: 'H', px: 12 }, ctx);
    grow(c);
    txt(c, w, { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
  });

  var days = gridDays();
  for (var r = 0; r < 6; r++) {
    var row = al(g, { name: 'Week ' + (r + 1), dir: 'H', gap: COL_GAP }, ctx);
    grow(row);
    row.layoutGrow = 1;
    row.primaryAxisSizingMode = 'FIXED';
    row.counterAxisSizingMode = 'FIXED';
    for (var c = 0; c < 7; c++) dayCell(row, days[r * 7 + c], ctx);
  }
  return g;
}

function monthFrame(name, ctx) {
  var f = screen(name, ctx);
  var hd = header(f, SYNCED, 'Month', ctx);
  var tb = toolbar(f, TITLE, ctx, 'Month');
  var gridH = H - PY * 2 - hd.height - tb.height - 32;
  monthGrid(f, gridH, ctx);
  retheme(f, ctx);
  return f;
}

// ---------- run ----------

await start();

var frames = [
  monthFrame('Main view / 4 month, light', LIGHT_CTX),
  monthFrame('Main view / 4 month, dark', DARK_CTX)
];
var saved = await exportAll([[frames[0], 'month-light.png'], [frames[1], 'month-dark.png']]);
var layout = await organize();
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved, layout: layout };
