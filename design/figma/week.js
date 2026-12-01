// openCal week view: the main screen at 1280 x 800 in light and dark, and the header in each sync state.
// Run from this folder:
//   node ../../../figma-agent-bridge-master/run.js week.js --out out --file openCal
//
// Run foundations.js first. This script reuses its theme variables, its icons and some of its
// symbols (day header, more chip, view switch, person bubble), so a change there shows up here.
// Colors come from the variables, not hex codes, so docs/ui-ux.md stays the one place for values.
// Scripts run in Figma's sandbox: no object spread, no ?. and no ??.

var PAGE = 'openCal / Screens';
var W = 1280;
var H = 800;
var PX = 28;
var PY = 24;
var GAP = 120;

var NOW = { clock: '9:41', ampm: 'AM', date: 'Tuesday, December 1', range: 'Nov 29 to Dec 5, 2026' };
var HOUSEHOLD = [['Alex', 'blue'], ['Jordan', 'purple'], ['Maya', 'rose'], ['Leo', 'green'], ['Family', 'amber']];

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

// ---------- variables and components from foundations.js ----------

var COL = null;
var LIGHT_MODE = null;
var DARK_MODE = null;
var NAME = {};
var LIGHT_CTX = null;
var DARK_CTX = null;
var COMP = {};

async function loadVariables() {
  var cols = await figma.variables.getLocalVariableCollectionsAsync();
  COL = cols.filter(function (c) { return c.name === 'openCal'; })[0];
  if (!COL) throw new Error('The openCal variables are missing. Run foundations.js first.');
  var darkCol = cols.filter(function (c) { return c.name === 'openCal dark'; })[0];
  LIGHT_MODE = COL.modes[0].modeId;
  var dm = COL.modes.filter(function (m) { return m.name === 'Dark'; })[0];
  DARK_MODE = dm ? dm.modeId : null;
  if (!DARK_MODE && !darkCol) throw new Error('No dark values found. Run foundations.js first.');
  var V = {};
  var VD = {};
  var all = await figma.variables.getLocalVariablesAsync('COLOR');
  all.forEach(function (v) {
    NAME[v.id] = v.name;
    if (v.variableCollectionId === COL.id) V[v.name] = v;
    else if (darkCol && v.variableCollectionId === darkCol.id) VD[v.name] = v;
  });
  LIGHT_CTX = { V: V, mode: LIGHT_MODE, dark: false };
  DARK_CTX = DARK_MODE ? { V: V, mode: DARK_MODE, dark: true } : { V: VD, mode: darkCol.modes[0].modeId, dark: true };
}

async function loadComponents() {
  await figma.loadAllPagesAsync();
  var want = ['Icon / back', 'Icon / forward', 'Icon / settings', 'Icon / auto theme',
    'Person bubble', 'Day header', 'Day header / today', 'More chip', 'View switch'];
  var found = figma.root.findAll(function (n) { return n.type === 'COMPONENT' && want.indexOf(n.name) >= 0; });
  found.forEach(function (c) { COMP[c.name] = c; });
  var missing = want.filter(function (n) { return !COMP[n]; });
  if (missing.length) throw new Error('Missing components: ' + missing.join(', ') + '. Run foundations.js first.');
}

function solid(token, ctx, opacity) {
  var v = ctx.V[token];
  if (!v) throw new Error('No variable ' + token);
  var p = { type: 'SOLID', color: v.valuesByMode[ctx.mode], opacity: opacity === undefined ? 1 : opacity };
  if (p.color && p.color.a !== undefined) p.color = { r: p.color.r, g: p.color.g, b: p.color.b };
  return [figma.variables.setBoundVariableForPaint(p, 'color', v)];
}
function fill(node, token, ctx) { node.fills = solid(token, ctx); }
function stroke(node, token, ctx, weight) { node.strokes = solid(token, ctx); node.strokeWeight = weight || 1; }

// Instances come bound to the light variables. On a plan with one variable mode the dark frame
// binds every paint to the variable of the same name in "openCal dark" instead.
function retheme(node, ctx) {
  function swap(list) {
    return list.map(function (p) {
      if (p.type === 'SOLID' && p.boundVariables && p.boundVariables.color) {
        var name = NAME[p.boundVariables.color.id];
        if (name && ctx.V[name] && ctx.V[name].id !== p.boundVariables.color.id) return solid(name, ctx, p.opacity)[0];
      }
      return p;
    });
  }
  if ('fills' in node && Array.isArray(node.fills)) node.fills = swap(node.fills);
  if ('strokes' in node && Array.isArray(node.strokes)) node.strokes = swap(node.strokes);
  if ('children' in node) node.children.forEach(function (c) { retheme(c, ctx); });
}

// ---------- type and layout (same helpers as foundations.js) ----------

var F = { family: 'Nunito', regular: 'Regular', bold: 'Bold', xbold: 'ExtraBold' };
async function loadFonts() {
  try {
    await figma.loadFontAsync({ family: 'Nunito', style: 'Regular' });
    await figma.loadFontAsync({ family: 'Nunito', style: 'Bold' });
    await figma.loadFontAsync({ family: 'Nunito', style: 'ExtraBold' });
  } catch (e) {
    F = { family: 'Inter', regular: 'Regular', bold: 'Bold', xbold: 'Extra Bold' };
    await figma.loadFontAsync({ family: 'Inter', style: 'Regular' });
    await figma.loadFontAsync({ family: 'Inter', style: 'Bold' });
    await figma.loadFontAsync({ family: 'Inter', style: 'Extra Bold' });
    log('Nunito is not available in this Figma; using Inter.');
  }
}

function txt(parent, str, o, ctx) {
  var t = figma.createText();
  t.fontName = { family: F.family, style: F[o.weight || 'regular'] };
  t.characters = String(str);
  t.fontSize = o.size || 16;
  t.fills = solid(o.token || 'theme/text', ctx);
  if (o.align) t.textAlignHorizontal = o.align;
  if (parent) parent.appendChild(t);
  return t;
}

// Text that fills its row and ends in an ellipsis after `lines` lines.
function clip(t, lines) {
  t.textAutoResize = 'HEIGHT';
  t.layoutAlign = 'STRETCH';
  t.textTruncation = 'ENDING';
  t.maxLines = lines;
  return t;
}

function al(parent, o, ctx) {
  var f = figma.createFrame();
  f.name = o.name || 'Group';
  f.layoutMode = o.dir === 'H' ? 'HORIZONTAL' : 'VERTICAL';
  f.itemSpacing = o.gap || 0;
  f.paddingLeft = f.paddingRight = (o.px !== undefined ? o.px : 0);
  f.paddingTop = f.paddingBottom = (o.py !== undefined ? o.py : 0);
  f.fills = [];
  if (o.fill) fill(f, o.fill, ctx);
  f.cornerRadius = o.radius || 0;
  if (o.w || o.h) f.resize(o.w || 10, o.h || 10);
  var horizontal = o.dir === 'H';
  f.primaryAxisSizingMode = (horizontal ? o.w : o.h) ? 'FIXED' : 'AUTO';
  f.counterAxisSizingMode = (horizontal ? o.h : o.w) ? 'FIXED' : 'AUTO';
  if (o.align) f.counterAxisAlignItems = o.align;
  if (o.justify) f.primaryAxisAlignItems = o.justify;
  f.clipsContent = false;
  if (parent) parent.appendChild(f);
  return f;
}

// A child that fills its parent along the parent's main axis.
function grow(node) { node.layoutGrow = 1; node.layoutAlign = 'STRETCH'; return node; }

function circle(parent, size, token, ctx) {
  var e = figma.createEllipse();
  e.resize(size, size);
  fill(e, token, ctx);
  if (parent) parent.appendChild(e);
  return e;
}

function personKey(name) {
  for (var i = 0; i < HOUSEHOLD.length; i++) if (HOUSEHOLD[i][0] === name) return HOUSEHOLD[i][1];
  return 'blue';
}

function setText(inst, str) {
  var t = inst.findOne(function (n) { return n.type === 'TEXT'; });
  if (t) t.characters = str;
}

// ---------- pieces ----------

function iconButton(parent, icon, label, ctx) {
  var b = al(parent, { name: label, dir: 'H', w: 52, h: 52, radius: 26, fill: 'theme/raised', align: 'CENTER', justify: 'CENTER' }, ctx);
  b.appendChild(COMP['Icon / ' + icon].createInstance());
  return b;
}

function syncStatus(parent, s, ctx) {
  var r = al(parent, { name: 'Sync status', dir: 'H', gap: 8, align: 'CENTER' }, ctx);
  circle(r, 10, s[0], ctx);
  txt(r, s[1], { size: 14, weight: 'bold' }, ctx);
  return r;
}

// Clock, today's date and sync status: the left side of the header.
function clockBlock(parent, s, ctx) {
  var g = al(parent, { name: 'Clock and date', dir: 'H', gap: 20, align: 'CENTER' }, ctx);
  var clock = al(g, { name: 'Clock', dir: 'H', gap: 6, align: 'MAX' }, ctx);
  try { clock.counterAxisAlignItems = 'BASELINE'; } catch (e) { /* older API: bottoms aligned instead */ }
  txt(clock, NOW.clock, { size: 56, weight: 'xbold' }, ctx);
  txt(clock, NOW.ampm, { size: 20, weight: 'xbold', token: 'theme/muted' }, ctx);
  var right = al(g, { name: 'Date and sync', dir: 'V', gap: 4 }, ctx);
  txt(right, NOW.date, { size: 20, weight: 'xbold' }, ctx);
  syncStatus(right, s, ctx);
  return g;
}

function header(parent, s, ctx) {
  var h = al(parent, { name: 'Header', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  h.layoutAlign = 'STRETCH';
  h.primaryAxisSizingMode = 'FIXED';
  clockBlock(h, s, ctx);
  var tools = al(h, { name: 'View, theme, settings', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  tools.appendChild(COMP['View switch'].createInstance());
  iconButton(tools, 'auto theme', 'Theme', ctx);
  iconButton(tools, 'settings', 'Settings', ctx);
}

// The people bar: one bubble per person. Shown: 3 px surface ring plus 2 px of their color.
function peopleBar(parent, ctx) {
  var row = al(parent, { name: 'People', dir: 'H', gap: 8, align: 'CENTER' }, ctx);
  HOUSEHOLD.forEach(function (p) {
    var holder = al(row, { name: p[0], dir: 'H', w: 54, h: 54, radius: 27, fill: 'theme/surface', align: 'CENTER', justify: 'CENTER' }, ctx);
    stroke(holder, 'person/' + p[1], ctx, 2);
    holder.strokeAlign = 'INSIDE';
    var b = COMP['Person bubble'].createInstance();
    b.fills = solid('person/' + p[1], ctx);
    setText(b, p[0].charAt(0));
    b.rescale(44 / 52);
    holder.appendChild(b);
  });
  return row;
}

function toolbar(parent, ctx) {
  var t = al(parent, { name: 'Toolbar', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  t.layoutAlign = 'STRETCH';
  t.primaryAxisSizingMode = 'FIXED';
  var nav = al(t, { name: 'Range', dir: 'H', gap: 8, align: 'CENTER' }, ctx);
  iconButton(nav, 'back', 'Back', ctx);
  var today = al(nav, { name: 'Today', dir: 'H', px: 22, h: 48, radius: 999, fill: 'theme/raised', align: 'CENTER' }, ctx);
  today.counterAxisSizingMode = 'FIXED';
  txt(today, 'Today', { size: 15, weight: 'xbold' }, ctx);
  iconButton(nav, 'forward', 'Forward', ctx);
  var title = txt(nav, NOW.range, { size: 28, weight: 'xbold' }, ctx);
  title.name = 'Range title';
  // A little more room between the buttons and the title than between the buttons.
  var spacer = figma.createFrame();
  spacer.name = 'Space';
  spacer.fills = [];
  spacer.resize(8, 1);
  nav.insertChild(nav.children.length - 1, spacer);
  peopleBar(t, ctx);
}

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

function removeNode(name) {
  figma.currentPage.children.filter(function (n) { return n.name === name; }).forEach(function (n) { n.remove(); });
}

function setMode(node, ctx) {
  node.setExplicitVariableModeForCollection(COL, ctx.dark && DARK_MODE ? DARK_MODE : LIGHT_MODE);
}

function weekFrame(name, ctx) {
  removeNode(name);
  var f = al(null, { name: name, dir: 'V', gap: 16, w: W, h: H, fill: 'theme/background' }, ctx);
  f.paddingLeft = f.paddingRight = PX;
  f.paddingTop = f.paddingBottom = PY;
  f.clipsContent = true;
  figma.currentPage.appendChild(f);
  setMode(f, ctx);
  header(f, SYNC[0], ctx);
  toolbar(f, ctx);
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

await loadFonts();
await h.page(PAGE);
await loadVariables();
await loadComponents();

var light = weekFrame('Week view / light', LIGHT_CTX);
var dark = weekFrame('Week view / dark', DARK_CTX);
var syncL = syncBoard('Week view / sync states, light', 'Sync states, light', LIGHT_CTX);
var syncD = syncBoard('Week view / sync states, dark', 'Sync states, dark', DARK_CTX);

light.x = 0; light.y = 0;
dark.x = W + GAP; dark.y = 0;
syncL.x = 0; syncL.y = H + GAP;
syncD.x = W + GAP; syncD.y = H + GAP;

var names = [[light, 'week-light.png'], [dark, 'week-dark.png'], [syncL, 'week-sync-light.png'], [syncD, 'week-sync-dark.png']];
var saved = [];
for (var i = 0; i < names.length; i++) {
  var out = await exportPng(names[i][0], names[i][1], 1);
  if (out) saved.push(out);
}
figma.viewport.scrollAndZoomIntoView([light, dark, syncL, syncD]);
return { page: PAGE, separateDarkCollection: !DARK_MODE, font: F.family, exported: saved.length };
