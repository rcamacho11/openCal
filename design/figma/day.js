// openCal day view: one column per person on a time grid, at 1280 x 800 in light and dark.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js day.js --out out --file openCal
//
// Two days are drawn. Tuesday is today: the now line, a past event and an empty column.
// Wednesday is busy: an all-day pill, events that overlap in one column, and a late event that
// runs past the bottom of the grid.

var FIRST_HOUR = 7;   // 7 AM
var LAST_HOUR = 20;   // 8 PM, the grid's last line
var GUTTER = 60;
var COL_GAP = 10;
var HEAD_H = 56;
var ALLDAY_H = 34;

// title, person, start, end (hours as decimals), place
var TUESDAY = {
  title: 'Tuesday, December 1', today: true, now: 9 + 41 / 60,
  allDay: [],
  events: [
    ['Gym', 'Alex', 7.5, 8.5, ''],
    ['Team call', 'Jordan', 10, 11, ''],
    ['Lunch with Sam', 'Alex', 12.5, 13.5, 'Cafe Rosa'],
    ['Soccer practice', 'Leo', 15.5, 17, 'Riverside Park'],
    ['Pizza night', 'Family', 18, 19.5, '']
  ]
};

var WEDNESDAY = {
  title: 'Wednesday, December 2', today: false, now: null,
  allDay: [['Grandma visiting', 'Family']],
  events: [
    ['Vet checkup', 'Alex', 8, 9, 'Oak Street Vet'],
    ['Call the bank', 'Alex', 8.5, 9.5, ''],
    ['Haircut', 'Maya', 11.5, 12.5, 'Studio 9'],
    ['Pick up Grandma', 'Jordan', 13, 14, 'Airport'],
    ['Soccer practice', 'Leo', 15.5, 17, 'Riverside Park'],
    ['Swim lesson', 'Maya', 16, 17, 'Aquatic Center'],
    ['Grocery run', 'Jordan', 17.5, 18.5, ''],
    ['Dinner with Grandma', 'Family', 18.5, 20, 'Luigi’s'],
    ['Movie night', 'Family', 20, 22, '']
  ]
};

function hourLabel(h) {
  var hr = h % 12 === 0 ? 12 : h % 12;
  return hr + (h < 12 ? ' AM' : ' PM');
}

function timeLabel(t) {
  var h = Math.floor(t);
  var m = Math.round((t - h) * 60);
  var hr = h % 12 === 0 ? 12 : h % 12;
  return hr + ':' + (m < 10 ? '0' : '') + m + ' ' + (h < 12 ? 'AM' : 'PM');
}

// Events that overlap in one column sit side by side in lanes.
function lanes(list) {
  var sorted = list.slice().sort(function (a, b) { return a[2] - b[2]; });
  var ends = [];
  var out = [];
  sorted.forEach(function (e) {
    var lane = 0;
    while (lane < ends.length && ends[lane] > e[2]) lane++;
    ends[lane] = e[3];
    out.push({ e: e, lane: lane });
  });
  // Each event gets the lane count of the cluster it overlaps with.
  out.forEach(function (o) {
    var n = 1;
    out.forEach(function (p) { if (p.e[2] < o.e[3] && p.e[3] > o.e[2]) n = Math.max(n, p.lane + 1, o.lane + 1); });
    o.count = n;
  });
  return out;
}

// A timed event, sized by its length. Short ones put the time beside the title.
function dayEvent(parent, e, x, y, w, hgt, past, ctx) {
  var key = personKey(e[1]);
  var c = box(parent, { name: e[0], x: x, y: y, w: w, h: hgt, radius: 12, fill: 'person/' + key + '-tint', clip: true }, ctx);
  var narrow = w < 150;
  var inner = al(c, { name: 'Content', dir: 'V', gap: 2, px: narrow ? 8 : 10, py: 7 }, ctx);
  inner.resize(w, inner.height);
  inner.primaryAxisSizingMode = 'AUTO';
  inner.counterAxisSizingMode = 'FIXED';
  var row = al(inner, { name: 'Title', dir: 'H', gap: 6, align: 'CENTER' }, ctx);
  stretch(row);
  if (!narrow) circle(row, 8, 'person/' + key, ctx);
  var t = txt(row, e[0], { size: narrow ? 14 : 15, weight: 'bold' }, ctx);
  t.layoutGrow = 1;
  t.textAutoResize = 'HEIGHT';
  t.textTruncation = 'ENDING';
  t.maxLines = 1;
  var timeStr = timeLabel(e[2]) + ' to ' + timeLabel(e[3]);
  if (narrow) {
    // Side by side with another event: the title only, on up to two lines.
    t.maxLines = hgt >= 50 ? 2 : 1;
  } else if (hgt < 50) {
    // One line: title, then the start time on the right.
    t.maxLines = 1;
    if (w > 150) txt(row, timeLabel(e[2]), { size: 12, weight: 'xbold', token: 'theme/muted' }, ctx);
  } else {
    clip(txt(inner, timeStr, { size: 12, weight: 'xbold', token: 'theme/muted' }, ctx), 1);
    if (e[4] && hgt >= 66) clip(txt(inner, e[4], { size: 13, weight: 'bold', token: 'theme/muted' }, ctx), 1);
  }
  if (past) c.opacity = 0.6;
  return c;
}

function dayGrid(parent, day, height, ctx) {
  var width = W - PX * 2;
  var g = box(parent, { name: 'Day by person', w: width, h: height }, ctx);
  var colW = (width - GUTTER - COL_GAP * (HOUSEHOLD.length - 1)) / HOUSEHOLD.length;
  var top = HEAD_H + ALLDAY_H + 12;
  var bottom = height - 40;
  var hourH = (bottom - top) / (LAST_HOUR - FIRST_HOUR);
  function yOf(t) { return top + (t - FIRST_HOUR) * hourH; }

  // Hour labels in the gutter, centered on their line.
  for (var hr = FIRST_HOUR; hr <= LAST_HOUR; hr++) {
    var l = txt(g, hourLabel(hr), { size: 12, weight: 'xbold', token: 'theme/muted', align: 'RIGHT' }, ctx);
    l.textAutoResize = 'HEIGHT';
    l.resize(GUTTER - 12, l.height);
    l.x = 0;
    l.y = yOf(hr) - l.height / 2;
  }
  var allDayLabel = txt(g, 'All day', { size: 12, weight: 'xbold', token: 'theme/muted', align: 'RIGHT' }, ctx);
  allDayLabel.textAutoResize = 'HEIGHT';
  allDayLabel.resize(GUTTER - 12, allDayLabel.height);
  allDayLabel.y = HEAD_H + (ALLDAY_H - allDayLabel.height) / 2;

  HOUSEHOLD.forEach(function (p, i) {
    var x = GUTTER + i * (colW + COL_GAP);
    var col = box(g, { name: p[0], x: x, w: colW, h: height, radius: 20, fill: day.today ? 'theme/today' : 'theme/surface', clip: true }, ctx);

    // Person at the top of the column.
    var head = al(col, { name: 'Person', dir: 'H', gap: 10, align: 'CENTER', justify: 'CENTER', w: colW, h: HEAD_H }, ctx);
    bubble(head, p[0], 36, false, ctx);
    txt(head, p[0], { size: 18, weight: 'xbold' }, ctx);

    // All-day row.
    var mine = day.allDay.filter(function (a) { return a[1] === p[0]; });
    mine.forEach(function (a) {
      var pill = al(col, { name: 'All-day: ' + a[0], dir: 'H', px: 12, h: 28, radius: 999, align: 'CENTER', fill: 'person/' + personKey(a[1]) }, ctx);
      pill.resize(colW - 16, 28);
      pill.x = 8;
      pill.y = HEAD_H + (ALLDAY_H - 28) / 2;
      var pt = txt(pill, a[0], { size: 14, weight: 'xbold', token: 'theme/onAccent' }, ctx);
      pt.layoutGrow = 1;
      pt.textTruncation = 'ENDING';
      pt.maxLines = 1;
    });

    // Hour lines.
    for (var hr = FIRST_HOUR; hr <= LAST_HOUR; hr++) {
      var line = figma.createRectangle();
      line.name = 'Hour ' + hr;
      line.resize(colW - 16, 1);
      line.x = 8;
      line.y = yOf(hr);
      fill(line, 'theme/line', ctx);
      col.appendChild(line);
    }

    var events = day.events.filter(function (e) { return e[1] === p[0]; });
    if (!events.length && !mine.length) {
      var empty = txt(col, 'Nothing planned', { size: 13, weight: 'bold', token: 'theme/muted', align: 'CENTER' }, ctx);
      empty.textAutoResize = 'HEIGHT';
      empty.resize(colW, empty.height);
      empty.y = yOf(FIRST_HOUR) + hourH * 0.5 - empty.height / 2;
    }
    lanes(events.filter(function (e) { return e[2] < LAST_HOUR; })).forEach(function (o) {
      var e = o.e;
      var y1 = yOf(Math.max(e[2], FIRST_HOUR)) + 1;
      var y2 = Math.min(yOf(e[3]), bottom) - 1;
      var laneW = (colW - 16 - 4 * (o.count - 1)) / o.count;
      var ex = 8 + o.lane * (laneW + 4);
      var past = day.now !== null && e[3] <= day.now;
      dayEvent(col, e, ex, y1, laneW, y2 - y1, past, ctx);
    });

    // Something after the last hour: say so at the bottom, like "+N more" in the week view.
    var later = events.filter(function (e) { return e[2] >= LAST_HOUR; });
    if (later.length) {
      var more = COMP['More chip'].createInstance();
      var first = later[0];
      setText(more, later.length === 1 ? first[0] + ', ' + timeLabel(first[2]) : later.length + ' more later');
      col.appendChild(more);
      more.x = (colW - more.width) / 2;
      more.y = height - more.height - 8;
    }
  });

  // Now line across every column, with its dot at the gutter edge.
  if (day.now !== null) {
    var ny = yOf(day.now);
    var nl = al(g, { name: 'Now line', dir: 'H', align: 'CENTER', w: width - GUTTER + 6, h: 12 }, ctx);
    nl.counterAxisSizingMode = 'FIXED';
    nl.x = GUTTER - 6;
    nl.y = ny - 6;
    circle(nl, 12, 'theme/accent', ctx);
    var bar = figma.createRectangle();
    bar.name = 'Line';
    bar.resize(width - GUTTER - 6, 2);
    fill(bar, 'theme/accent', ctx);
    nl.appendChild(bar);
  }
  return g;
}

function dayFrame(name, day, ctx) {
  var f = screen(name, ctx);
  var hd = header(f, SYNCED, 'Day', ctx);
  var tb = toolbar(f, day.title, ctx, 'Day');
  var gridH = H - PY * 2 - hd.height - tb.height - 32;
  dayGrid(f, day, gridH, ctx);
  retheme(f, ctx);
  return f;
}

// ---------- run ----------

await start();

var frames = [
  dayFrame('Main view / 2 day, light', TUESDAY, LIGHT_CTX),
  dayFrame('Main view / 2 day, dark', TUESDAY, DARK_CTX),
  dayFrame('Main view / 3 busy day, light', WEDNESDAY, LIGHT_CTX),
  dayFrame('Main view / 3 busy day, dark', WEDNESDAY, DARK_CTX)
];
var saved = await exportAll([
  [frames[0], 'day-light.png'], [frames[1], 'day-dark.png'],
  [frames[2], 'day-busy-light.png'], [frames[3], 'day-busy-dark.png']
]);
var layout = await organize();
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved, layout: layout };
