// Shared helpers for the openCal screen scripts. Run it first, joined with a screen script:
//   node ../../../figma-agent-bridge-master/run.js lib.js day.js --out out --file openCal
//
// Run foundations.js once before any screen. Colors come from its variables, never hex codes,
// so docs/ui-ux.md stays the one place for values. Scripts run in Figma's sandbox: no object
// spread, no ?. and no ??.

var PAGE = 'openCal / Screens';
var W = 1280;
var H = 800;
var PX = 28;
var PY = 24;
var GAP = 120;

var NOW = { clock: '9:41', ampm: 'AM', date: 'Tuesday, December 1' };
var HOUSEHOLD = [['Alex', 'blue'], ['Jordan', 'purple'], ['Maya', 'rose'], ['Leo', 'green'], ['Family', 'amber']];
var SYNCED = ['theme/success', 'Synced 2 min ago'];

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
  var icons = ['back', 'forward', 'settings', 'auto theme', 'close', 'done', 'private', 'share link',
    'list', 'sync', 'problem', 'add person', 'time', 'place', 'edit', 'remove', 'repeat', 'notes', 'today', 'add',
    'search', 'video', 'wifi', 'light', 'dark'];
  var want = icons.map(function (i) { return 'Icon / ' + i; }).concat(
    ['Person bubble', 'More chip', 'View switch', 'Logo / App icon', 'Logo / Wordmark',
      'Day header', 'Day header / today']);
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

// ---------- type and layout ----------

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

// Text that wraps at a fixed width.
function para(parent, str, width, o, ctx) {
  var t = txt(parent, str, o, ctx);
  t.textAutoResize = 'HEIGHT';
  t.resize(width, t.height);
  if (o.lineHeight) t.lineHeight = { unit: 'PIXELS', value: o.lineHeight };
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

// A frame without auto layout, for things placed by coordinates (the day timeline).
function box(parent, o, ctx) {
  var f = figma.createFrame();
  f.name = o.name || 'Box';
  f.resize(Math.max(1, o.w), Math.max(1, o.h));
  f.x = o.x || 0;
  f.y = o.y || 0;
  f.fills = [];
  if (o.fill) fill(f, o.fill, ctx);
  f.cornerRadius = o.radius || 0;
  f.clipsContent = !!o.clip;
  if (parent) parent.appendChild(f);
  return f;
}

function grow(node) { node.layoutGrow = 1; node.layoutAlign = 'STRETCH'; return node; }
function stretch(node) { node.layoutAlign = 'STRETCH'; node.primaryAxisSizingMode = 'FIXED'; return node; }

function space(parent, w, h) {
  var s = figma.createFrame();
  s.name = 'Space';
  s.fills = [];
  s.resize(w || 1, h || 1);
  parent.appendChild(s);
  return s;
}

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

function icon(parent, name, size, token, ctx) {
  var i = COMP['Icon / ' + name].createInstance();
  if (size && size !== i.width) i.rescale(size / i.width);
  if (token) {
    i.findAll(function (n) { return 'strokes' in n && n.strokes.length; }).forEach(function (n) { n.strokes = solid(token, ctx); });
    i.findAll(function (n) { return 'fills' in n && Array.isArray(n.fills) && n.fills.length && n.type !== 'FRAME'; }).forEach(function (n) { n.fills = solid(token, ctx); });
  }
  if (parent) parent.appendChild(i);
  return i;
}

// ---------- shared pieces ----------

function iconButton(parent, name, label, ctx) {
  var b = al(parent, { name: label, dir: 'H', w: 52, h: 52, radius: 26, fill: 'theme/raised', align: 'CENTER', justify: 'CENTER' }, ctx);
  icon(b, name, 24, null, ctx);
  return b;
}

// kind: primary, secondary or disabled (a primary at 40%).
function button(parent, label, kind, ctx, iconName) {
  var primary = kind !== 'secondary';
  var b = al(parent, { name: 'Button: ' + label, dir: 'H', gap: 8, px: 26, h: 52, radius: 999, align: 'CENTER', fill: primary ? 'theme/accent' : 'theme/raised' }, ctx);
  b.counterAxisSizingMode = 'FIXED';
  if (iconName) icon(b, iconName, 22, primary ? 'theme/onAccent' : 'theme/text', ctx);
  txt(b, label, { size: 16, weight: 'xbold', token: primary ? 'theme/onAccent' : 'theme/text' }, ctx);
  if (kind === 'disabled') b.opacity = 0.4;
  return b;
}

function syncStatus(parent, s, ctx) {
  var r = al(parent, { name: 'Sync status', dir: 'H', gap: 8, align: 'CENTER' }, ctx);
  circle(r, 10, s[0], ctx);
  txt(r, s[1], { size: 14, weight: 'bold' }, ctx);
  return r;
}

function clockBlock(parent, s, ctx) {
  var g = al(parent, { name: 'Clock and date', dir: 'H', gap: 20, align: 'CENTER' }, ctx);
  var clock = al(g, { name: 'Clock', dir: 'H', gap: 6, align: 'MAX' }, ctx);
  try { clock.counterAxisAlignItems = 'BASELINE'; } catch (e) { /* older API */ }
  txt(clock, NOW.clock, { size: 56, weight: 'xbold' }, ctx);
  txt(clock, NOW.ampm, { size: 20, weight: 'xbold', token: 'theme/muted' }, ctx);
  var right = al(g, { name: 'Date and sync', dir: 'V', gap: 4 }, ctx);
  txt(right, NOW.date, { size: 20, weight: 'xbold' }, ctx);
  if (s) syncStatus(right, s, ctx);
  return g;
}

// The view switch from its symbol, with the chosen look on one "Thumb" layer behind the words
// instead of on a segment. Every main view has the same Thumb, so smart animate slides it from
// the old choice to the new one. thumb: [x, width] to draw it partway, for the motion board.
var SWITCH_SHADOW = [{ type: 'DROP_SHADOW', color: { r: 0, g: 0, b: 0, a: 0.12 }, offset: { x: 0, y: 1 }, radius: 3, spread: 0, visible: true, blendMode: 'NORMAL' }];
function viewSwitch(parent, view, ctx, thumb) {
  var v = COMP['View switch'].createInstance();
  parent.appendChild(v);
  v = v.detachInstance();
  var chosen = null;
  v.children.forEach(function (seg) {
    var on = seg.name === view;
    if (on) chosen = seg;
    seg.fills = [];
    seg.effects = [];
    var t = seg.findOne(function (n) { return n.type === 'TEXT'; });
    if (t) t.fills = solid(on ? 'theme/text' : 'theme/muted', ctx);
  });
  var r = figma.createRectangle();
  r.name = 'Thumb';
  fill(r, 'theme/surface', ctx);
  r.effects = SWITCH_SHADOW;
  r.cornerRadius = 22;
  v.insertChild(0, r);
  r.layoutPositioning = 'ABSOLUTE';
  r.resize(thumb ? thumb[1] : chosen.width, chosen.height);
  r.x = thumb ? thumb[0] : chosen.x;
  r.y = chosen.y;
  return v;
}

function header(parent, s, view, ctx) {
  var h = al(parent, { name: 'Header', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(h);
  clockBlock(h, s, ctx);
  var tools = al(h, { name: 'View, theme, settings', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  iconButton(tools, 'search', 'Search', ctx);
  viewSwitch(tools, view, ctx);
  iconButton(tools, 'auto theme', 'Theme', ctx);
  iconButton(tools, 'settings', 'Settings', ctx);
  return h;
}

// A person bubble at any size. ring: shown in the people bar.
function bubble(parent, person, size, ring, ctx) {
  var key = personKey(person);
  var holder = null;
  if (ring) {
    holder = al(parent, { name: person, dir: 'H', w: size + 10, h: size + 10, radius: (size + 10) / 2, fill: 'theme/surface', align: 'CENTER', justify: 'CENTER' }, ctx);
    stroke(holder, 'person/' + key, ctx, 2);
    holder.strokeAlign = 'INSIDE';
  }
  var b = COMP['Person bubble'].createInstance();
  b.fills = solid('person/' + key, ctx);
  setText(b, person.charAt(0));
  b.rescale(size / 52);
  (holder || parent).appendChild(b);
  return holder || b;
}

function peopleBar(parent, ctx) {
  var row = al(parent, { name: 'People', dir: 'H', gap: 8, align: 'CENTER' }, ctx);
  HOUSEHOLD.forEach(function (p) { bubble(row, p[0], 44, true, ctx); });
  return row;
}

// The title of each view, for the ones off to the side of the title box.
var VIEW_TITLES = { Day: 'Tuesday, December 1', Week: 'Nov 29 to Dec 5, 2026', Month: 'December 2026' };
var VIEW_ORDER = ['Day', 'Week', 'Month'];

// The title sits in a box between the range buttons and the people bar that cuts off whatever
// is outside it. All three views' titles are in it, side by side in view order, with this view's
// in sight. Smart animate slides them across, so a title never passes behind the buttons or
// the people bubbles.
function toolbar(parent, title, ctx, view) {
  view = view || 'Week';
  var t = al(parent, { name: 'Toolbar', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(t);
  var nav = al(t, { name: 'Range', dir: 'H', gap: 8, align: 'CENTER' }, ctx);
  iconButton(nav, 'back', 'Back', ctx);
  var today = al(nav, { name: 'Today', dir: 'H', px: 22, h: 48, radius: 999, fill: 'theme/raised', align: 'CENTER' }, ctx);
  today.counterAxisSizingMode = 'FIXED';
  txt(today, 'Today', { size: 15, weight: 'xbold' }, ctx);
  iconButton(nav, 'forward', 'Forward', ctx);
  var box = al(t, { name: 'Range title', dir: 'H', h: 48, align: 'CENTER' }, ctx);
  box.layoutGrow = 1;
  box.counterAxisSizingMode = 'FIXED';
  box.clipsContent = true;
  peopleBar(t, ctx);
  var here = VIEW_ORDER.indexOf(view);
  VIEW_ORDER.forEach(function (v, i) {
    var tt = txt(box, v === view ? title : VIEW_TITLES[v], { size: 28, weight: 'xbold' }, ctx);
    tt.name = 'Title: ' + v;
    tt.layoutPositioning = 'ABSOLUTE';
    tt.x = 8 + (i - here) * box.width;
    tt.y = (box.height - tt.height) / 2;
  });
  return t;
}

// Top-level frames on the page, whether loose or already moved into a section by organize().
function screenFrames() {
  var list = [];
  figma.currentPage.children.forEach(function (n) {
    if (n.type === 'SECTION') n.children.forEach(function (c) { list.push(c); });
    else list.push(n);
  });
  return list;
}
function findScreen(name) {
  return screenFrames().filter(function (n) { return n.name === name; })[0] || null;
}
function removeNode(name) {
  screenFrames().filter(function (n) { return n.name === name; }).forEach(function (n) { n.remove(); });
}
function removePrefix(prefix) {
  screenFrames().filter(function (n) { return n.name.indexOf(prefix) === 0; }).forEach(function (n) { n.remove(); });
}

function setMode(node, ctx) {
  node.setExplicitVariableModeForCollection(COL, ctx.dark && DARK_MODE ? DARK_MODE : LIGHT_MODE);
}

// An empty 1280 x 800 screen with the outer padding, ready for content.
function screen(name, ctx, gap) {
  removeNode(name);
  var f = al(null, { name: name, dir: 'V', gap: gap === undefined ? 16 : gap, w: W, h: H, fill: 'theme/background' }, ctx);
  f.paddingLeft = f.paddingRight = PX;
  f.paddingTop = f.paddingBottom = PY;
  f.clipsContent = true;
  figma.currentPage.appendChild(f);
  setMode(f, ctx);
  return f;
}

async function exportAll(list) {
  var saved = [];
  for (var i = 0; i < list.length; i++) {
    var out = await exportPng(list[i][0], list[i][1], 1);
    if (out) saved.push(out);
  }
  return saved;
}

async function start() {
  await loadFonts();
  await h.page(PAGE);
  await loadVariables();
  await loadComponents();
}

// ---------- page layout and prototype ----------
//
// Every screen script ends with `await organize()`, and `organize.js` runs it on its own. It puts
// each frame in the section for its flow, in the order a person moves through them (light left,
// dark right), then wipes and rebuilds every prototype link. Scripts delete and rebuild their
// frames, which gives them new ids, so the links are always rebuilt from the tables below.
//
// Frame names follow one pattern: "<Flow> / <n> <what>, <light|dark>".

var SCREENS_PAGE = 'openCal / Screens';
var FOUNDATIONS_PAGE = 'openCal / Foundations';

// Section name, then the frame name prefixes it holds, in order.
var SECTIONS = [
  ['1 Start up', ['Start /', 'Setup /']],
  ['2 Main views', ['Main view /']],
  ['3 Event details and editor', ['Event details /', 'Event editor /']],
  ['4 Settings', ['Settings /', 'Device /']],
  ['5 Sign in', ['Sign in /']],
  ['6 Import', ['Import /']],
  ['7 Offline and errors', ['States /']],
  ['8 Search', ['Search /']]
];
var SECTION_PAD = 120;
var SECTION_TOP = 200;
var SECTION_GAP = 400;

// Motion follows docs/ui-ux.md. null means an instant change.
var MOTION = {
  view: { type: 'SMART_ANIMATE', easing: { type: 'EASE_OUT' }, duration: 0.2 },
  // Day, Week, Month: the thumb slides (it is a matching layer) and the calendar is pushed out
  // the side it goes to. Later is to the right, so Day to Week pushes left.
  later: { type: 'PUSH', direction: 'LEFT', matchLayers: true, easing: { type: 'EASE_OUT' }, duration: 0.3 },
  earlier: { type: 'PUSH', direction: 'RIGHT', matchLayers: true, easing: { type: 'EASE_OUT' }, duration: 0.3 },
  state: { type: 'SMART_ANIMATE', easing: { type: 'EASE_OUT' }, duration: 0.2 },
  sheet: { type: 'MOVE_IN', direction: 'TOP', matchLayers: true, easing: { type: 'EASE_OUT' }, duration: 0.25 },
  dialog: { type: 'DISSOLVE', easing: { type: 'EASE_OUT' }, duration: 0.15 },
  page: { type: 'DISSOLVE', easing: { type: 'EASE_OUT' }, duration: 0.2 },
  search: { type: 'SMART_ANIMATE', easing: { type: 'EASE_OUT' }, duration: 0.25 },
  theme: { type: 'DISSOLVE', easing: { type: 'EASE_IN_AND_OUT' }, duration: 1.5 },
  none: null
};

var S_SPLASH = 'Start / 1 splash', S_FIRST = 'Start / 2 first run', S_OFFLINE = 'Start / 3 first run offline';
var SU = ['', 'Setup / 1 wifi list', 'Setup / 2 wifi password', 'Setup / 3 wifi connecting', 'Setup / 4 wifi failed',
  'Setup / 5 clock', 'Setup / 6 time zone'];
var DV_WIFI = 'Device / 1 wifi', DV_TIME = 'Device / 2 date and time';
var DV_LOC = ['', '', '', 'Device / 3 location search', 'Device / 4 location results', 'Device / 5 location picked',
  'Device / 6 location advanced'];
var M_WEEK = 'Main view / 1 week', M_DAY = 'Main view / 2 day', M_BUSY = 'Main view / 3 busy day', M_MONTH = 'Main view / 4 month';
var M_ADD = 'Main view / 7 add button';
var D_EDIT = 'Event details / 1 editable', D_READ = 'Event details / 2 read only';
var E_NEW = 'Event editor / 1 new', E_EDIT = 'Event editor / 2 edit', E_TIME = 'Event editor / 3 pick time',
  E_NUM = 'Event editor / 4 place numbers', E_REPEAT = 'Event editor / 5 save repeating',
  E_DELETE = 'Event editor / 6 delete confirm', E_FAILED = 'Event editor / 7 save failed';
var SET_PEOPLE = 'Settings / 1 people and calendars', SET_PROTON = 'Settings / 2 calendar proton',
  SET_LINK = 'Settings / 3 calendar share link', SET_PERSON = 'Settings / 4 edit person',
  SET_ADD_LINK = 'Settings / 5 add share link', SET_DEVICE = 'Settings / 6 device', SET_RECONNECT = 'Settings / 7 reconnect needed',
  SET_ADD_CAL = 'Settings / 11 add calendar', SET_ADD_PUBLIC = 'Settings / 12 add share link google public',
  SET_NOT_PUBLIC = 'Settings / 13 calendar google not public';
var SI = ['', 'Sign in / 1 choose service', 'Sign in / 2 choose service v1', 'Sign in / 3 password', 'Sign in / 4 wrong password',
  'Sign in / 5 2fa', 'Sign in / 6 human check', 'Sign in / 7 human check phone', 'Sign in / 8 signing in',
  'Sign in / 9 pick calendars', 'Sign in / 10 google', 'Sign in / 11 outlook', 'Sign in / 12 icloud'];
var IM = ['', 'Import / 1 plug in', 'Import / 2 pick file', 'Import / 3 name', 'Import / 4 cant read'];
var X_OFFLINE = 'States / 1 offline', X_ERROR = 'States / 2 calendar error';
var SR = ['', 'Search / 1 open', 'Search / 2 by name', 'Search / 3 by day', 'Search / 4 video calls',
  'Search / 5 nothing found', 'Search / 6 found', 'Search / 7 found closed'];

// Where the prototype starts. Each name is a flow in Figma's prototype panel.
// Offline and calendar errors come from the network, not a tap, so they start flows of their own.
var FLOWS = [['openCal', S_SPLASH + ', light'], ['openCal, dark', S_SPLASH + ', dark'],
  ['Offline', X_OFFLINE + ', light'], ['Wi-Fi failed', SU[4] + ', light'], ['Wi-Fi failed, dark', SU[4] + ', dark'], ['Calendar error', X_ERROR + ', light'], ['Sign in for later', SI[1] + ', light'], ['Sign in for later, dark', SI[1] + ', dark'],
  ['Google public link', SET_ADD_PUBLIC + ', light'], ['Google calendar not public', SET_NOT_PUBLIC + ', light'],
  ['Google public link, dark', SET_ADD_PUBLIC + ', dark'], ['Google calendar not public, dark', SET_NOT_PUBLIC + ', dark']];

// Boards that show pieces side by side. They are laid out with their flow but are not screens.
var BOARDS = ['Main view / 5 sync states', 'Main view / 6 view switch motion', 'Main view / 8 add button motion', 'Event editor / 8 keyboard', 'States / 3 problem words', 'Settings / 8 sync button', 'Settings / 9 switch motion', 'Settings / 10 tab slide'];

// [screens, layer path, target, motion, trigger]
// - screens: one frame name or a list, without ", light" or ", dark". Links are made in both themes.
// - layer path: layer names from the frame down, joined by " > ". Empty means the frame itself.
//   A function instead gets the frame and returns the layers.
// - target: a frame name, 'BACK', 'THEME' (the same screen in the other theme), 'LIGHT' or 'DARK'.
// - trigger: a number of seconds to wait instead of a tap.
var MAIN_SCREENS = [M_WEEK, M_DAY, M_BUSY, M_MONTH, X_OFFLINE, X_ERROR, SR[7]];
var WEEK_SCREENS = [M_WEEK, X_OFFLINE, X_ERROR, SR[7]];
var CARD_SCREENS = [M_WEEK, M_DAY, M_BUSY, X_OFFLINE, X_ERROR, SR[7]];
var SHEETS = [SET_PROTON, SET_LINK, SET_PERSON];
var TOP_BAR = [SET_ADD_LINK, SET_ADD_PUBLIC, SET_ADD_CAL].concat(SI.slice(1).filter(function (n) { return n !== SI[6]; }), IM.slice(1));
var CALENDAR_ROWS = [SET_PEOPLE, SET_RECONNECT];

var LINKS = [
  // Start up
  // The prototype starts offline, so first run opens on Wi-Fi.
  [S_SPLASH, '', SU[1], 'page', 1.5],
  [SU[1], 'Networks > Park home', SU[2], 'page'],
  [SU[1], 'Button: Skip for now', SU[5], 'page'],
  [[SU[2], SU[3], SU[4], SU[5], SU[6]], 'Top bar > Back', 'BACK'],
  [SU[2], 'Keyboard > Connect', SU[3], 'page'],
  [SU[3], '', S_FIRST, 'page', 2],
  [SU[4], 'Button: Type the password again', SU[2], 'page'],
  [SU[4], 'Button: Other networks', SU[1], 'page'],
  [SU[5], 'Time zone > Change', SU[6], 'page'],
  [SU[5], 'Button: Continue', S_OFFLINE, 'page'],
  [SU[6], 'Keyboard > Done', 'BACK'],
  [S_FIRST, 'Sign in to your calendar', SI[2], 'page'],
  [S_FIRST, 'Paste a share link', SET_ADD_LINK, 'page'],
  [S_FIRST, 'Import a calendar file', IM[1], 'page'],
  [S_OFFLINE, 'Import a calendar file', IM[1], 'page'],
  [S_OFFLINE, 'Add events yourself', E_NEW, 'page'],
  [S_OFFLINE, 'Button: Connect to Wi-Fi', SU[1], 'page'],

  // Header on every main screen. The view switch slides toward the view picked (see VIEW_LINKS).
  [MAIN_SCREENS, 'View, theme, settings > Theme', 'THEME', 'theme'],
  [MAIN_SCREENS, 'View, theme, settings > Settings', SET_PEOPLE, 'page'],
  [MAIN_SCREENS, 'View, theme, settings > Search', SR[1], 'search'],
  [X_ERROR, 'Date and sync (opens settings)', SET_RECONNECT, 'page'],

  // Week, day and month. Tapping an event opens its sheet; Swim lesson is on a read-only calendar.
  [CARD_SCREENS, function (f) { return eventCards(f).filter(function (c) { return c.name !== 'Swim lesson'; }); }, D_EDIT, 'sheet'],
  [CARD_SCREENS, function (f) { return eventCards(f).filter(function (c) { return c.name === 'Swim lesson'; }); }, D_READ, 'sheet'],
  [WEEK_SCREENS, 'WED 2 > More chip', M_BUSY, 'view'],
  [WEEK_SCREENS, 'SAT 5', E_NEW, 'sheet'],
  // The + grows into the editor (add.js). Figma can't grow one layer into another frame, so the
  // prototype dissolves and the motion board shows the real motion.
  [M_ADD, 'Add event', E_NEW, 'page'],
  [M_MONTH, 'Dec 1 > More chip', M_DAY, 'view'],
  [M_MONTH, 'Dec 2 > More chip', M_BUSY, 'view'],
  [M_MONTH, 'Nov 29', M_WEEK, 'view'], [M_MONTH, 'Nov 30', M_WEEK, 'view'], [M_MONTH, 'Dec 1', M_WEEK, 'view'],
  [M_MONTH, 'Dec 2', M_WEEK, 'view'], [M_MONTH, 'Dec 3', M_WEEK, 'view'], [M_MONTH, 'Dec 4', M_WEEK, 'view'],
  [M_MONTH, 'Dec 5', M_WEEK, 'view'],

  // Event details
  [[D_EDIT, D_READ], 'Event details sheet > Close', 'BACK'],
  [[D_EDIT, D_READ], 'Dim (tap to close)', 'BACK'],
  [D_EDIT, 'Button: Edit', E_EDIT, 'sheet'],
  [D_EDIT, 'Button: Delete', E_DELETE, 'dialog'],

  // Event editor
  [[E_NEW, E_EDIT], 'Close without saving', 'BACK'],
  [[E_TIME, E_NUM, E_FAILED], 'Close without saving', M_WEEK, 'page'],
  [E_NEW, 'Top bar > Button: Save', M_WEEK, 'page'],
  [E_EDIT, 'Top bar > Button: Save', E_REPEAT, 'dialog'],
  [E_FAILED, 'Top bar > Button: Save', M_WEEK, 'page'],
  [[E_NEW, E_EDIT], 'Starts > time', E_TIME, 'dialog'],
  [E_TIME, 'Time picker > Done', 'BACK'],
  [E_NEW, 'Keyboard: letters > 123', E_NUM, 'none'],
  [E_NUM, 'Keyboard: numbers > ABC', 'BACK'],
  [E_REPEAT, 'Save a repeating event > Button: Save', E_FAILED, 'dialog'],
  [E_REPEAT, 'Save a repeating event > Button: Cancel', 'BACK'],
  [E_DELETE, 'Delete confirm > Button: Delete', M_WEEK, 'dialog'],
  [E_DELETE, 'Delete confirm > Button: Cancel', 'BACK'],
  [E_DELETE, 'Dim (tap to cancel)', 'BACK'],

  // Settings
  [[SET_PEOPLE, SET_DEVICE, SET_RECONNECT], 'Back to the calendar', M_WEEK, 'page'],
  // The tabs slide like Day, Week and Month: Device is later, so it pushes in from the right.
  [[SET_PEOPLE, SET_RECONNECT], 'Switch > Device', SET_DEVICE, 'later'],
  [SET_DEVICE, 'Switch > People and calendars', SET_PEOPLE, 'earlier'],
  [SET_DEVICE, 'Theme > Switch > Light', 'LIGHT', 'theme'],
  [SET_DEVICE, 'Theme > Switch > Dark', 'DARK', 'theme'],
  [CALENDAR_ROWS, 'Calendars > Alex', SET_PROTON, 'sheet'],
  [CALENDAR_ROWS, 'Calendars > Work', SET_PROTON, 'sheet'],
  [CALENDAR_ROWS, 'Calendars > Soccer club', SET_LINK, 'sheet'],
  [CALENDAR_ROWS, 'Button: Edit person', SET_PERSON, 'sheet'],
  [CALENDAR_ROWS, 'Button: Add calendar', SET_ADD_CAL, 'page'],
  [SET_ADD_CAL, 'Sign in to an account', SI[1], 'page'],
  [SET_ADD_CAL, 'Paste a share link', SET_ADD_LINK, 'page'],
  [SET_ADD_CAL, 'Import from a USB stick', IM[1], 'page'],
  [SET_DEVICE, 'Wi-Fi > Button: Change', DV_WIFI, 'page'],
  [SET_DEVICE, 'Date and time > Button: Change', DV_TIME, 'page'],
  [[DV_WIFI, DV_TIME], 'Top bar > Back', SET_DEVICE, 'page'],
  [DV_TIME, 'Time zone > Change', SU[6], 'page'],
  [SET_DEVICE, 'Location > Button: Change', DV_LOC[3], 'page'],
  [DV_LOC.slice(3), 'Top bar > Back', 'BACK'],
  [DV_LOC[3], 'Keyboard > Row 1 > p', DV_LOC[4], 'none'],
  [[DV_LOC[3], DV_LOC[4]], 'Button: Type latitude and longitude', DV_LOC[6], 'page'],
  [DV_LOC[4], 'Cities > Portland, Oregon', DV_LOC[5], 'page'],
  [DV_LOC[5], 'Button: Save location', SET_DEVICE, 'page'],
  [DV_LOC[5], 'Button: Search again', DV_LOC[3], 'page'],
  [DV_LOC[6], 'Button: Save location', SET_DEVICE, 'page'],
  [SET_RECONNECT, 'Button: Reconnect', SI[3], 'page'],
  [SHEETS, 'Sheet > Close', 'BACK'],
  [SHEETS, 'Dim (tap to close)', 'BACK'],
  [SET_LINK, 'Button: Replace link', SET_ADD_LINK, 'page'],
  [SET_ADD_LINK, 'Button: Add calendar', SET_PEOPLE, 'page'],
  [SET_ADD_PUBLIC, 'Button: Add calendar', SET_PEOPLE, 'page'],
  [SET_NOT_PUBLIC, 'Button: Replace link', SET_ADD_LINK, 'page'],

  // Sign in. "Back" and "Close" in the top bar step back.
  [TOP_BAR, 'Top bar > Back', 'BACK'],
  [TOP_BAR, 'Top bar > Close', 'BACK'],
  [SI[6], 'Window bar > Close', 'BACK'],
  [SI[1], 'Services > Proton', SI[3], 'page'],
  [SI[1], 'Services > Google', SI[10], 'page'],
  [SI[1], 'Services > Outlook', SI[11], 'page'],
  [SI[1], 'Services > iCloud', SI[12], 'page'],
  [SI[2], 'Services > Proton', SI[3], 'page'],
  [SI[3], 'Button: Sign in', SI[4], 'state'],
  [SI[4], 'Button: Sign in', SI[5], 'page'],
  [SI[5], 'Button: Continue', SI[6], 'page'],
  [SI[6], 'Button: Done', SI[8], 'page'],
  [SI[6], 'Button: Use my phone', SI[7], 'page'],
  [SI[7], 'Button: Done', SI[8], 'page'],
  [SI[7], 'Button: Solve it here', SI[6], 'page'],
  [SI[8], '', SI[9], 'state', 2],
  [SI[9], 'Button: Add 4 calendars', M_WEEK, 'page'],
  [SI[10], 'Button: Paste the link', SET_ADD_LINK, 'page'],
  [[SI[10], SI[11]], 'Button: Cancel', 'BACK'],
  [SI[11], 'Button: Paste the link', SET_ADD_LINK, 'page'],
  [SI[12], 'Button: Sign in', SI[8], 'page'],

  // Search. The button grows into a pill and the week slides down under the results.
  // Close or picking a result closes it the same way back.
  [SR.slice(1, 6), 'Search > Close search', M_WEEK, 'search'],
  [SR[1], 'Try > soccer', SR[2], 'none'],
  [SR[1], 'Try > Friday', SR[3], 'none'],
  [SR[1], 'Try > video call', SR[4], 'none'],
  [SR[1], 'Try > karate', SR[5], 'none'],
  [SR[1], 'Keyboard: letters > s', SR[2], 'none'],
  [SR[2], 'Soccer practice, Today', SR[6], 'search'],
  [SR[6], 'Event details sheet > Close', SR[7], 'dialog'],
  [SR[6], 'Dim (tap to close)', SR[7], 'dialog'],
  [SR[7], '', M_WEEK, 'state', 4],
  [SR[3], 'Go to Friday, December 4', M_WEEK, 'view'],
  [SR[3], 'Movie night, Fri, Dec 4', M_WEEK, 'view'],

  // Import. Plugging the stick in is shown by a short wait.
  [IM[1], '', IM[2], 'state', 2],
  [[IM[2], IM[4]], 'family-calendar.ics', IM[3], 'page'],
  [IM[2], 'old-work-calendar.ics', IM[4], 'state'],
  [IM[3], 'Button: Import calendar', M_WEEK, 'page']
];

// Which view each main screen shows: 0 day, 1 week, 2 month. Picking a later view pushes the
// calendar left, an earlier one pushes it right.
var VIEW_OF = {};
VIEW_OF[M_DAY] = VIEW_OF[M_BUSY] = 0;
VIEW_OF[M_WEEK] = VIEW_OF[X_OFFLINE] = VIEW_OF[X_ERROR] = VIEW_OF[SR[7]] = 1;
VIEW_OF[M_MONTH] = 2;
var VIEW_LINKS = [];
MAIN_SCREENS.forEach(function (s) {
  [['Day', M_DAY], ['Week', M_WEEK], ['Month', M_MONTH]].forEach(function (v, to) {
    if (to === VIEW_OF[s]) return;
    VIEW_LINKS.push([s, 'View switch > ' + v[0], v[1], to > VIEW_OF[s] ? 'later' : 'earlier']);
  });
});
LINKS = VIEW_LINKS.concat(LINKS);

function themeOf(name) { return /, dark$/.test(name) ? 'dark' : (/, light$/.test(name) ? 'light' : null); }
function baseOf(name) { return name.replace(/, (light|dark)$/, ''); }
function numberOf(name) { var m = /\/ (\d+)/.exec(name); return m ? Number(m[1]) : 0; }

function findPath(frame, path) {
  if (!path) return frame;
  var node = frame;
  var steps = path.split(' > ');
  for (var i = 0; i < steps.length && node; i++) {
    var step = steps[i];
    node = node.findOne(function (n) { return n.name === step; });
  }
  return node;
}

// Every event card on a week or day screen. The read-only one opens the read-only sheet.
function eventCards(frame) {
  return frame.findAll(function (n) {
    return n.type === 'FRAME' && n.children && n.children.some(function (c) { return c.name === 'Title' || c.name === 'Content'; }) &&
      n.name !== 'Event details sheet';
  });
}

function getSection(name) {
  var s = figma.currentPage.children.filter(function (n) { return n.type === 'SECTION' && n.name === name; })[0];
  if (!s) { s = figma.createSection(); s.name = name; figma.currentPage.appendChild(s); }
  return s;
}

function layoutScreens() {
  var frames = screenFrames().filter(function (n) { return n.type === 'FRAME'; });
  var used = {};
  var x = 0;
  SECTIONS.forEach(function (spec) {
    var mine = frames.filter(function (f) {
      return spec[1].some(function (p) { return f.name.indexOf(p) === 0; });
    });
    if (!mine.length) return;
    mine.sort(function (a, b) {
      var pa = spec[1].filter(function (p) { return a.name.indexOf(p) === 0; })[0];
      var pb = spec[1].filter(function (p) { return b.name.indexOf(p) === 0; })[0];
      return (spec[1].indexOf(pa) - spec[1].indexOf(pb)) || (numberOf(a.name) - numberOf(b.name)) ||
        (themeOf(a.name) === 'dark') - (themeOf(b.name) === 'dark');
    });
    var section = getSection(spec[0]);
    var rows = [];
    mine.forEach(function (f) {
      used[f.id] = true;
      var row = rows.filter(function (r) { return r.base === baseOf(f.name); })[0];
      if (!row) { row = { base: baseOf(f.name), light: null, dark: null }; rows.push(row); }
      row[themeOf(f.name) === 'dark' ? 'dark' : 'light'] = f;
    });
    var y = SECTION_TOP;
    rows.forEach(function (r) {
      var tallest = 0;
      [r.light, r.dark].forEach(function (f, i) {
        if (!f) return;
        section.appendChild(f);
        f.x = SECTION_PAD + i * (W + GAP);
        f.y = y;
        tallest = Math.max(tallest, f.height);
      });
      y += tallest + GAP;
    });
    section.x = x;
    section.y = 0;
    section.resizeWithoutConstraints(SECTION_PAD * 2 + W * 2 + GAP, y - GAP + SECTION_PAD);
    x += section.width + SECTION_GAP;
  });
  // Sections that are no longer in the table, once emptied, go away.
  figma.currentPage.children.forEach(function (n) {
    if (n.type === 'SECTION' && !n.children.length) n.remove();
  });
  return frames.filter(function (f) { return !used[f.id]; }).map(function (f) { return f.name; });
}

async function linkPrototype() {
  var frames = screenFrames().filter(function (n) { return n.type === 'FRAME'; });
  var byName = {};
  frames.forEach(function (f) { byName[f.name] = f; });
  var problems = [];

  // Start clean: scripts clone screens, and a clone keeps the links of what it was cloned from.
  for (var i = 0; i < frames.length; i++) {
    var linked = frames[i].findAll(function (n) { return n.reactions && n.reactions.length; });
    if (frames[i].reactions && frames[i].reactions.length) linked.push(frames[i]);
    for (var j = 0; j < linked.length; j++) await linked[j].setReactionsAsync([]);
  }

  var all = LINKS;

  var count = 0;
  for (var k = 0; k < all.length; k++) {
    var link = all[k];
    var screens = typeof link[0] === 'string' ? [link[0]] : link[0];
    for (var s = 0; s < screens.length; s++) {
      var themes = ['light', 'dark'];
      for (var t = 0; t < themes.length; t++) {
        var theme = themes[t];
        var from = byName[screens[s] + ', ' + theme];
        if (!from) { problems.push('No frame ' + screens[s] + ', ' + theme); continue; }
        var nodes = typeof link[1] === 'function' ? link[1](from) : [findPath(from, link[1])].filter(function (n) { return n; });
        if (!nodes.length && typeof link[1] === 'function') continue;
        if (!nodes.length) { problems.push('No layer "' + link[1] + '" in ' + from.name); continue; }
        var action;
        if (link[2] === 'BACK') action = { type: 'BACK' };
        else {
          var toName = link[2] === 'THEME' ? screens[s] + ', ' + (theme === 'light' ? 'dark' : 'light')
            : link[2] === 'LIGHT' ? screens[s] + ', light'
            : link[2] === 'DARK' ? screens[s] + ', dark'
            : link[2] + ', ' + theme;
          if (toName === from.name) continue;
          var to = byName[toName];
          if (!to) { problems.push('No frame ' + toName + ' for ' + from.name); continue; }
          action = { type: 'NODE', destinationId: to.id, navigation: 'NAVIGATE', transition: MOTION[link[3] || 'page'], resetScrollPosition: true };
        }
        var trigger = typeof link[4] === 'number' ? { type: 'AFTER_TIMEOUT', timeout: link[4] } : { type: 'ON_CLICK' };
        for (var n = 0; n < nodes.length; n++) {
          var existing = (nodes[n].reactions || []).filter(function (r) { return r.trigger.type !== trigger.type; });
          await nodes[n].setReactionsAsync(existing.concat([{ trigger: trigger, actions: [action] }]));
          count++;
        }
      }
    }
  }

  figma.currentPage.flowStartingPoints = FLOWS.filter(function (f) { return byName[f[1]]; })
    .map(function (f) { return { nodeId: byName[f[1]].id, name: f[0] }; });

  return { links: count, problems: problems, unreachable: unreachable(byName, all) };
}

// Screens that no flow reaches by tapping. Boards are left out.
function unreachable(byName, links) {
  var seen = {};
  var queue = FLOWS.map(function (f) { return f[1]; });
  while (queue.length) {
    var name = queue.shift();
    if (seen[name] || !byName[name]) continue;
    seen[name] = true;
    var base = baseOf(name);
    var theme = themeOf(name);
    links.forEach(function (l) {
      var screens = typeof l[0] === 'string' ? [l[0]] : l[0];
      if (screens.indexOf(base) < 0 || l[2] === 'BACK') return;
      var next = l[2] === 'THEME' ? base + ', ' + (theme === 'light' ? 'dark' : 'light')
        : l[2] === 'LIGHT' ? base + ', light' : l[2] === 'DARK' ? base + ', dark' : l[2] + ', ' + theme;
      queue.push(next);
    });
  }
  return Object.keys(byName).filter(function (n) { return !seen[n] && themeOf(n) && BOARDS.indexOf(baseOf(n)) < 0; });
}

// Moves the foundations boards into labelled sections, top to bottom. Nothing is rebuilt, so
// the components and every instance of them stay as they are.
var FOUNDATION_SECTIONS = [
  ['Logo', ['Light logo', 'Dark logo']],
  ['Color', ['Theme colors', 'Person colors']],
  ['Type and shape', ['Type and shape']],
  ['Icons', ['Light icons', 'Dark icons']],
  ['Symbols', ['Light symbols', 'Dark symbols']],
  ['Design rules', ['Design rules']],
  ['Component masters', ['Component masters']]
];
var BOARD_GAP = 120;

function layoutFoundations() {
  var boards = screenFrames();
  // An empty frame named "Frame" is a leftover from an old run.
  boards.filter(function (n) { return n.type === 'FRAME' && n.name === 'Frame' && !n.children.length; }).forEach(function (n) { n.remove(); });
  var y = 0;
  FOUNDATION_SECTIONS.forEach(function (spec) {
    var mine = spec[1].map(function (name) { return findScreen(name); }).filter(function (n) { return n; });
    if (!mine.length) return;
    var section = getSection(spec[0]);
    var x = SECTION_PAD;
    var tallest = 0;
    mine.forEach(function (b) {
      section.appendChild(b);
      b.x = x;
      b.y = SECTION_TOP;
      x += b.width + BOARD_GAP;
      tallest = Math.max(tallest, b.height);
    });
    section.x = 0;
    section.y = y;
    section.resizeWithoutConstraints(x - BOARD_GAP + SECTION_PAD, SECTION_TOP + tallest + SECTION_PAD);
    y += section.height + SECTION_GAP / 2;
  });
  figma.currentPage.children.forEach(function (n) {
    if (n.type === 'SECTION' && !n.children.length) n.remove();
  });
}

// Lays out both pages and rebuilds the prototype. Returns what could not be placed or linked.
async function organize() {
  var back = figma.currentPage;
  await h.page(FOUNDATIONS_PAGE);
  layoutFoundations();
  await h.page(SCREENS_PAGE);
  var loose = layoutScreens();
  var proto = await linkPrototype();
  if (back !== figma.currentPage) await figma.setCurrentPageAsync(back);
  return { unplaced: loose, links: proto.links, problems: proto.problems, unreachable: proto.unreachable };
}
