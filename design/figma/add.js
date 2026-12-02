// openCal add button: a round + button at the bottom right of the main views, and how it opens
// the event editor. At 1280 x 800 in light and dark.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js add.js --out out --file openCal
//
// Run foundations.js, week.js and editor.js first: the frames are copies of the week view, and
// the motion board ends on a copy of the new event editor.
//
// The button shows only when a calendar has editing turned on (FR-16). It floats 12 px in from
// the bottom right corner of the calendar, over the last day. A tap presses it to 92% for
// 100 ms, then the circle grows from where it is into the whole screen in 300 ms (ease-out):
// its corners go from round to square and its color from accent to the background, and the
// editor fades in on it for the last 150 ms. The keyboard then slides up as it always does.
// Close runs it backwards, so the editor shrinks back into the button. With reduced motion the
// editor only fades in, 200 ms.
//
// Frames: the week with the button, and a board with four moments of the open motion.

var SIZE = 64;
var INSET = 12;
// The bottom right corner of the calendar: the outer padding, nothing else below or beside it.
var BTN_X = W - PX - INSET - SIZE;
var BTN_Y = H - PY - INSET - SIZE;
var SCALE = 0.36;
var MOMENT_GAP = 32;

function addButton(parent, ctx, scale) {
  var s = SIZE * (scale || 1);
  var b = al(parent, { name: 'Add event', dir: 'H', w: s, h: s, radius: s / 2, fill: 'theme/accent', align: 'CENTER', justify: 'CENTER' }, ctx);
  icon(b, 'add', 28 * (scale || 1), 'theme/onAccent', ctx);
  b.layoutPositioning = 'ABSOLUTE';
  b.x = BTN_X + (SIZE - s) / 2;
  b.y = BTN_Y + (SIZE - s) / 2;
  return b;
}

function weekCopy(name, ctx) {
  var week = findScreen(ctx.dark ? 'Main view / 1 week, dark' : 'Main view / 1 week, light');
  if (!week) throw new Error('Run week.js first.');
  removeNode(name);
  var f = week.clone();
  f.name = name;
  figma.currentPage.appendChild(f);
  // A + drawn by hand on the week frame is replaced by the one this script makes.
  f.findAll(function (n) { return n.name === 'Add event'; }).forEach(function (n) { n.remove(); });
  return f;
}

function editorCopy(ctx) {
  var e = findScreen(ctx.dark ? 'Event editor / 1 new, dark' : 'Event editor / 1 new, light');
  if (!e) throw new Error('Run editor.js first.');
  return e.clone();
}

// The circle on its way to the whole screen, grown from the button's bottom right corner.
// `editor` shows the editor fading in on it.
function growing(f, w, h, radius, token, editorOpacity, ctx) {
  var right = BTN_X + SIZE;
  var bottom = BTN_Y + SIZE;
  var x = Math.max(0, right - w + (W - right) * (w / W));
  var y = Math.max(0, bottom - h + (H - bottom) * (h / H));
  var shape = box(null, { name: 'Growing', x: x, y: y, w: w, h: h, radius: radius, fill: token, clip: true }, ctx);
  f.appendChild(shape);
  shape.layoutPositioning = 'ABSOLUTE';
  shape.x = x;
  shape.y = y;
  if (editorOpacity) {
    var e = editorCopy(ctx);
    shape.appendChild(e);
    e.x = -x;
    e.y = -y;
    e.opacity = editorOpacity;
  } else {
    icon(shape, 'add', 28, 'theme/onAccent', ctx);
    var i = shape.children[shape.children.length - 1];
    i.x = w - SIZE / 2 - 16;
    i.y = h - SIZE / 2 - 16;
  }
  return shape;
}

function motionBoard(name, ctx) {
  removeNode(name);
  var b = al(null, { name: name, dir: 'V', gap: 28, px: 48, py: 40, w: Math.ceil(W * SCALE * 4 + MOMENT_GAP * 3 + 48 * 2), fill: 'theme/background' }, ctx);
  b.primaryAxisSizingMode = 'AUTO';
  figma.currentPage.appendChild(b);
  setMode(b, ctx);
  txt(b, 'Add button motion', { size: 30, weight: 'xbold' }, ctx);
  para(b, 'The circle grows from the button into the editor in 300 ms, ease-out. Its corners square off and its color turns from accent to the background, and the editor fades in on it for the last 150 ms. Close runs it backwards. Reduced motion: the editor fades in, 200 ms.', Math.ceil(W * SCALE * 4 + MOMENT_GAP * 3), { size: 16, token: 'theme/muted', lineHeight: 24 }, ctx);

  var row = al(b, { name: 'Moments', dir: 'H', gap: MOMENT_GAP }, ctx);
  var moments = [
    ['Tap, 0 to 100 ms', 'Pressed to 92%', function (f) { addButton(f, ctx, 0.92); }],
    ['120 ms', 'The circle grows and rounds off', function (f) { growing(f, 420, 300, 60, 'theme/accent', 0, ctx); }],
    ['220 ms', 'Nearly full, the editor fades in', function (f) { growing(f, 1150, 720, 28, 'theme/background', 0.5, ctx); }],
    ['300 ms', 'The editor, then the keyboard slides up', null]
  ];
  moments.forEach(function (m) {
    var col = al(row, { name: m[0], dir: 'V', gap: 10 }, ctx);
    var f;
    if (m[2]) {
      f = weekCopy(name + ' tmp', ctx);
      m[2](f);
    } else {
      f = editorCopy(ctx);
    }
    f.name = 'Frame';
    col.appendChild(f);
    f.rescale(SCALE);
    txt(col, m[0], { size: 18, weight: 'xbold' }, ctx);
    txt(col, m[1], { size: 14, weight: 'bold', token: 'theme/muted' }, ctx);
  });
  retheme(b, ctx);
  return b;
}

// ---------- run ----------

await start();

var outs = [];
var frames = [];
[LIGHT_CTX, DARK_CTX].forEach(function (ctx) {
  var theme = ctx.dark ? 'dark' : 'light';
  var f = weekCopy('Main view / 7 add button, ' + theme, ctx);
  addButton(f, ctx);
  retheme(f, ctx);
  var m = motionBoard('Main view / 8 add button motion, ' + theme, ctx);
  frames.push(f, m);
  outs.push([f, 'week-add-' + theme + '.png'], [m, 'add-motion-' + theme + '.png']);
});
var saved = await exportAll(outs);
var layout = await organize();
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved, layout: layout };
