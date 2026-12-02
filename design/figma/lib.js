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
    'list', 'sync', 'problem', 'add person', 'time', 'place', 'edit', 'remove', 'repeat', 'notes', 'today', 'add'];
  var want = icons.map(function (i) { return 'Icon / ' + i; }).concat(
    ['Person bubble', 'More chip', 'View switch', 'Logo / App icon', 'Logo / Wordmark']);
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

// The view switch symbol shows Week. Move the selected look to another segment.
function viewSwitch(parent, view, ctx) {
  var v = COMP['View switch'].createInstance();
  parent.appendChild(v);
  v.children.forEach(function (seg) {
    var on = seg.name === view;
    seg.fills = on ? solid('theme/surface', ctx) : [];
    seg.effects = on ? [{ type: 'DROP_SHADOW', color: { r: 0, g: 0, b: 0, a: 0.12 }, offset: { x: 0, y: 1 }, radius: 3, spread: 0, visible: true, blendMode: 'NORMAL' }] : [];
    var t = seg.findOne(function (n) { return n.type === 'TEXT'; });
    if (t) t.fills = solid(on ? 'theme/text' : 'theme/muted', ctx);
  });
  return v;
}

function header(parent, s, view, ctx) {
  var h = al(parent, { name: 'Header', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(h);
  clockBlock(h, s, ctx);
  var tools = al(h, { name: 'View, theme, settings', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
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

function toolbar(parent, title, ctx) {
  var t = al(parent, { name: 'Toolbar', dir: 'H', gap: 16, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(t);
  var nav = al(t, { name: 'Range', dir: 'H', gap: 8, align: 'CENTER' }, ctx);
  iconButton(nav, 'back', 'Back', ctx);
  var today = al(nav, { name: 'Today', dir: 'H', px: 22, h: 48, radius: 999, fill: 'theme/raised', align: 'CENTER' }, ctx);
  today.counterAxisSizingMode = 'FIXED';
  txt(today, 'Today', { size: 15, weight: 'xbold' }, ctx);
  iconButton(nav, 'forward', 'Forward', ctx);
  space(nav, 8, 1);
  var tt = txt(nav, title, { size: 28, weight: 'xbold' }, ctx);
  tt.name = 'Range title';
  peopleBar(t, ctx);
  return t;
}

function removeNode(name) {
  figma.currentPage.children.filter(function (n) { return n.name === name; }).forEach(function (n) { n.remove(); });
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

// Lays frames out in rows of two (light left, dark right), below anything already at `top`.
function place(frames, top) {
  var y = top;
  for (var i = 0; i < frames.length; i += 2) {
    frames[i].x = 0; frames[i].y = y;
    var hgt = frames[i].height;
    if (frames[i + 1]) { frames[i + 1].x = W + GAP; frames[i + 1].y = y; hgt = Math.max(hgt, frames[i + 1].height); }
    y += hgt + GAP;
  }
  return y;
}

// The lowest point used on the page by frames whose names don't start with `prefix`.
function bottomOfOthers(prefix) {
  var y = 0;
  figma.currentPage.children.forEach(function (n) {
    if (n.name.indexOf(prefix) !== 0) y = Math.max(y, n.y + n.height + GAP);
  });
  return y;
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
