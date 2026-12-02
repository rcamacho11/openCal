// openCal event details: the sheet that opens from the bottom when an event is tapped, over the
// week view, in light and dark. One frame for a writable calendar (Edit and Delete) and one for a
// read-only calendar. Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js details.js --out out --file openCal
//
// Run foundations.js and week.js first: the sheet sits over a copy of the week view frames.
// The week behind is dimmed by a layer of theme/background, so tapping anywhere outside the
// sheet closes it, like the Close button (docs/ui-ux.md, Interaction).

var SHEET_W = 720;

// time: [day, hours]. repeat: words or ''. writable: shows Edit and Delete.
var EVENTS = {
  writable: {
    title: 'Soccer practice', person: 'Leo',
    time: ['Tuesday, December 1', '3:30 to 5:00 PM'],
    repeat: 'Repeats every Tuesday and Wednesday',
    place: 'Riverside Park',
    notes: 'Bring shin guards and a water bottle. Pick up is at the north gate.',
    calendar: 'Leo’s activities', source: 'Proton',
    writable: true
  },
  readOnly: {
    title: 'Swim lesson', person: 'Maya',
    time: ['Wednesday, December 2', '4:00 to 4:45 PM'],
    repeat: '',
    place: 'Aquatic Center',
    notes: 'Lane 3 with coach Dana.',
    calendar: 'Swim club', source: 'Share link',
    writable: false
  }
};

// One detail line: a muted icon on the left, the words beside it.
function detailRow(parent, iconName, lines, ctx) {
  var r = al(parent, { name: iconName, dir: 'H', gap: 16, align: 'MIN' }, ctx);
  stretch(r);
  icon(r, iconName, 24, 'theme/muted', ctx);
  var words = al(r, { name: 'Words', dir: 'V', gap: 2 }, ctx);
  words.layoutGrow = 1;
  lines.forEach(function (l, i) {
    var t = para(words, l, SHEET_W - 64 - 40, { size: i === 0 ? 18 : 16, weight: i === 0 ? 'bold' : 'regular', token: i === 0 ? 'theme/text' : 'theme/muted', lineHeight: i === 0 ? 24 : 22 }, ctx);
    t.layoutAlign = 'STRETCH';
  });
  return r;
}

function sourceChip(parent, label, ctx) {
  var c = al(parent, { name: 'Source chip: ' + label, dir: 'H', px: 12, h: 28, fill: 'theme/raised', radius: 999, align: 'CENTER' }, ctx);
  c.counterAxisSizingMode = 'FIXED';
  txt(c, label, { size: 13, weight: 'xbold' }, ctx);
  return c;
}

function sheet(ev, ctx) {
  var s = al(null, { name: 'Event details sheet', dir: 'V', gap: 22, w: SHEET_W, fill: 'theme/surface' }, ctx);
  s.paddingLeft = s.paddingRight = 32;
  s.paddingTop = 24;
  s.paddingBottom = 28;
  s.topLeftRadius = s.topRightRadius = 20;
  s.bottomLeftRadius = s.bottomRightRadius = 0;
  stroke(s, 'theme/line', ctx, 1);
  s.strokeAlign = 'INSIDE';
  s.strokeBottomWeight = 0;

  // Title and person on the left, Close on the right.
  var top = al(s, { name: 'Title row', dir: 'H', gap: 16, align: 'MIN', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(top);
  var head = al(top, { name: 'Title and person', dir: 'V', gap: 10 }, ctx);
  head.layoutGrow = 1;
  var title = txt(head, ev.title, { size: 28, weight: 'xbold' }, ctx);
  title.name = 'Title';
  clip(title, 2);
  var who = al(head, { name: 'Person', dir: 'H', gap: 10, align: 'CENTER' }, ctx);
  bubble(who, ev.person, 32, false, ctx);
  txt(who, ev.person, { size: 17, weight: 'bold' }, ctx);
  iconButton(top, 'close', 'Close', ctx);

  var list = al(s, { name: 'Details', dir: 'V', gap: 16 }, ctx);
  list.layoutAlign = 'STRETCH';
  detailRow(list, 'time', ev.time, ctx);
  if (ev.repeat) detailRow(list, 'repeat', [ev.repeat], ctx);
  if (ev.place) detailRow(list, 'place', [ev.place], ctx);
  if (ev.notes) {
    var n = detailRow(list, 'notes', [ev.notes], ctx);
    var t = n.findOne(function (x) { return x.type === 'TEXT'; });
    t.fontName = { family: F.family, style: F.regular };
  }
  var cal = al(list, { name: 'Calendar', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  icon(cal, 'today', 24, 'theme/muted', ctx);
  txt(cal, ev.calendar, { size: 18, weight: 'bold' }, ctx);
  sourceChip(cal, ev.source, ctx);

  var foot = al(s, { name: 'Actions', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  stretch(foot);
  foot.paddingTop = 4;
  if (ev.writable) {
    button(foot, 'Edit', 'primary', ctx, 'edit');
    button(foot, 'Delete', 'secondary', ctx, 'remove');
  } else {
    var ro = al(foot, { name: 'Read only', dir: 'H', gap: 16, h: 32, align: 'CENTER' }, ctx);
    ro.counterAxisSizingMode = 'FIXED';
    icon(ro, 'private', 24, 'theme/muted', ctx);
    txt(ro, 'Read only', { size: 16, weight: 'bold', token: 'theme/muted' }, ctx);
  }
  return s;
}

function detailsFrame(name, weekName, ev, ctx) {
  removeNode(name);
  var week = figma.currentPage.findOne(function (n) { return n.name === weekName && n.parent === figma.currentPage; });
  if (!week) throw new Error('No frame "' + weekName + '". Run week.js first.');
  var f = week.clone();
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

  var s = sheet(ev, ctx);
  f.appendChild(s);
  s.layoutPositioning = 'ABSOLUTE';
  s.x = (W - SHEET_W) / 2;
  s.y = H - s.height;
  retheme(s, ctx);
  return f;
}

// ---------- run ----------

await start();

var frames = [
  detailsFrame('Event details / light', 'Week view / light', EVENTS.writable, LIGHT_CTX),
  detailsFrame('Event details / dark', 'Week view / dark', EVENTS.writable, DARK_CTX),
  detailsFrame('Event details / read only, light', 'Week view / light', EVENTS.readOnly, LIGHT_CTX),
  detailsFrame('Event details / read only, dark', 'Week view / dark', EVENTS.readOnly, DARK_CTX)
];
place(frames, bottomOfOthers('Event details'));
var saved = await exportAll([
  [frames[0], 'event-details-light.png'], [frames[1], 'event-details-dark.png'],
  [frames[2], 'event-details-read-only-light.png'], [frames[3], 'event-details-read-only-dark.png']
]);
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved };
