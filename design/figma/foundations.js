// openCal foundations: logo, colors, type, icons, symbols and design rules, in light and dark.
// Run from this folder:
//   node ../../../figma-agent-bridge-master/run.js lib.js foundations.js --out out --file openCal
//
// lib.js goes first only for its layout: layoutFoundations() puts each board in its section.
//
// Colors are Figma variables: an "openCal" collection with Light and Dark modes, or, on a
// plan with one mode, "openCal" for light and "openCal dark" under the same names.
// Logo, icons and symbols are components on the light boards; the dark boards hold
// instances of them with the Dark mode set, so one edit updates both.
// Scripts run in Figma's sandbox: no object spread, no ?. and no ??.

var PAGE = 'openCal / Foundations';
var BOARD_W = 1200;
var GAP = 120;

var TOKENS = ['background', 'surface', 'raised', 'line', 'text', 'muted', 'accent', 'onAccent', 'today', 'success', 'warning', 'error'];
var LIGHT = {
  background: '#F7F8FA', surface: '#FFFFFF', raised: '#F0F2F5', line: '#E3E6EB', text: '#16181D', muted: '#5B6270',
  accent: '#2F6FEB', onAccent: '#FFFFFF', today: '#F5F8FE', success: '#3A8F36', warning: '#B87600', error: '#C93D66'
};
var DARK = {
  background: '#0E1116', surface: '#171B22', raised: '#1F242D', line: '#2A303A', text: '#ECEEF2', muted: '#9AA3B2',
  accent: '#6EA0FF', onAccent: '#0E1116', today: '#1B2230', success: '#6CC766', warning: '#F2B53C', error: '#FF7A9E'
};
var USE = {
  background: 'Page behind everything', surface: 'Day columns, cards, panels', raised: 'Buttons, inputs, chips, switches',
  line: 'Dividers and borders', text: 'Main text and icons', muted: 'Times, labels, hints', accent: 'Today, links, main button, now line',
  onAccent: 'Text and icons on accent or person colors', today: 'Background of the current day', success: 'Synced', warning: 'Sync is late', error: 'Sync failed'
};
// key, label, light dot, light tint, dark dot, dark tint
var PEOPLE = [
  ['blue', 'Blue', '#2F6FEB', '#E2EBFC', '#6EA0FF', '#2A3853'],
  ['purple', 'Purple', '#7352D9', '#EBE7FA', '#A68CFF', '#363453'],
  ['rose', 'Rose', '#C93D66', '#F7E4EA', '#FF7A9E', '#4A303D'],
  ['green', 'Green', '#3A8F36', '#E3EFE3', '#6CC766', '#2A4131'],
  ['amber', 'Amber', '#B87600', '#F5ECDB', '#F2B53C', '#473D28'],
  ['teal', 'Teal', '#0F8F7E', '#DDEFED', '#3CC7B2', '#1F4142'],
  ['orange', 'Orange', '#D2572A', '#F9E7E1', '#FF8F5A', '#4A352E'],
  ['slate', 'Slate', '#5B6B82', '#E8EAEE', '#94A3B8', '#323943']
];
// Sample household used on the symbols board.
var HOUSEHOLD = [['Alex', 'blue'], ['Jordan', 'purple'], ['Maya', 'rose'], ['Leo', 'green'], ['Family', 'amber']];

var ICONS = [
  ['back', '<path d="M15 5l-7 7 7 7"/>'],
  ['forward', '<path d="M9 5l7 7-7 7"/>'],
  ['today', '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/><circle cx="12" cy="15.2" r="1.8" fill="#16181D"/>'],
  ['day', '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M12 4.5v15"/>'],
  ['week', '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M9.2 4.5v15M14.8 4.5v15"/>'],
  ['month', '<rect x="3.5" y="4.5" width="17" height="15" rx="3"/><path d="M3.5 9.5h17M3.5 14.5h17M9.2 9.5v10M14.8 9.5v10"/>'],
  ['people', '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0"/><circle cx="17" cy="9.5" r="2.4"/><path d="M15.6 14.3A4.5 4.5 0 0 1 21 18.6"/>'],
  ['add person', '<circle cx="10" cy="8.5" r="3.5"/><path d="M3.5 20a6.5 6.5 0 0 1 11-4.7M18.5 14v6M15.5 17h6"/>'],
  ['settings', '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'],
  ['light', '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>'],
  ['dark', '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>'],
  ['auto theme', '<circle cx="12" cy="12" r="8"/><path d="M12 4a8 8 0 0 0 0 16z" fill="#16181D"/>'],
  ['sync', '<path d="M20 11a8 8 0 0 0-14.3-4.9L4 8M4 4v4h4M4 13a8 8 0 0 0 14.3 4.9L20 16M20 20v-4h-4"/>'],
  ['time', '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>'],
  ['place', '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>'],
  ['list', '<path d="M9 7h11M9 12h11M9 17h11"/><circle cx="4.8" cy="7" r="1" fill="#16181D"/><circle cx="4.8" cy="12" r="1" fill="#16181D"/><circle cx="4.8" cy="17" r="1" fill="#16181D"/>'],
  ['add', '<path d="M12 5v14M5 12h14"/>'],
  ['done', '<path d="M5 12.5l4.5 4.5L19 7.5"/>'],
  ['close', '<path d="M6 6l12 12M18 6L6 18"/>'],
  ['share link', '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>'],
  ['private', '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>'],
  ['offline', '<path d="M7 18h10.5a3.5 3.5 0 0 0 .8-6.9A6 6 0 0 0 7.2 9.5 4.3 4.3 0 0 0 7 18z"/><path d="M4 4l16 16"/>'],
  ['problem', '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2v.1"/>'],
  ['remove', '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>'],
  ['edit', '<path d="M15.5 5.5l3 3L8.5 18.5 4.5 19.5l1-4z"/><path d="M13.5 7.5l3 3"/>'],
  ['repeat', '<path d="M4.5 11.5V10a3 3 0 0 1 3-3h12M16.5 4l3 3-3 3M19.5 12.5V14a3 3 0 0 1-3 3h-12M7.5 20l-3-3 3-3"/>'],
  ['notes', '<path d="M5 6.5h14M5 11h14M5 15.5h14M5 20h8"/>'],
  ['search', '<circle cx="10.5" cy="10.5" r="6.5"/><path d="M15.3 15.3L20 20"/>'],
  ['video', '<rect x="3" y="6.5" width="12.5" height="11" rx="2.5"/><path d="M15.5 10.5l5-3v9l-5-3z"/>'],
  // Arcs are separate paths, outer first, so a weak signal can fade the outer ones.
  ['wifi', '<path d="M2.5 9.2a14 14 0 0 1 19 0"/><path d="M5.6 12.7a9.5 9.5 0 0 1 12.8 0"/><path d="M8.8 16.1a5 5 0 0 1 6.4 0"/><circle cx="12" cy="19.4" r="1.1" fill="#16181D"/>'],
  ['sd card', '<path d="M6 21.5a2 2 0 0 1-2-2V7l4.5-4.5H18a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2Z"/><path d="M10 6.5v3.5M13 6.5v3.5M16 6.5v3.5"/>'],
  ['download', '<path d="M12 4v11M7 10.5l5 5 5-5"/><path d="M4.5 16.5v1.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-1.5"/>']
];

var MARK_SVG = '<svg width="64" height="64" viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">' +
  '<rect x="6" y="10" width="52" height="48" rx="14" fill="#2F6FEB"/>' +
  '<rect x="18" y="4" width="7" height="13" rx="3.5" fill="#2F6FEB"/>' +
  '<rect x="39" y="4" width="7" height="13" rx="3.5" fill="#2F6FEB"/>' +
  '<circle cx="32" cy="35" r="12" fill="none" stroke="#FFFFFF" stroke-width="3"/>' +
  '<path d="M32 23 A12 12 0 0 0 32 47 Z" fill="#FFFFFF"/></svg>';
var APP_GLYPH_SVG = '<svg width="24" height="24" viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">' +
  '<circle cx="12" cy="12" r="8" fill="none" stroke="#FFFFFF" stroke-width="2"/>' +
  '<path d="M12 4 A8 8 0 0 0 12 20 Z" fill="#FFFFFF"/></svg>';

// ---------- variables ----------

var V = {};
var VD = {};
var COL = null;
var DARK_COL = null;
var LIGHT_ID = null;
var DARK_ID = null;

async function ensureVariables() {
  var cols = await figma.variables.getLocalVariableCollectionsAsync();
  COL = cols.filter(function (c) { return c.name === 'openCal'; })[0];
  if (!COL) COL = figma.variables.createVariableCollection('openCal');
  LIGHT_ID = COL.modes[0].modeId;
  COL.renameMode(LIGHT_ID, 'Light');
  var dark = COL.modes.filter(function (m) { return m.name === 'Dark'; })[0];
  if (dark) DARK_ID = dark.modeId;
  else {
    try { DARK_ID = COL.addMode('Dark'); } catch (e) { DARK_ID = null; log('Could not add a Dark mode to the variables (' + e.message + '). Dark values go in the "openCal dark" collection.'); }
  }
  // Without a second mode (Figma Starter allows one), dark values go in their own
  // collection, "openCal dark", under the same names.
  if (!DARK_ID) {
    DARK_COL = cols.filter(function (c) { return c.name === 'openCal dark'; })[0];
    if (!DARK_COL) DARK_COL = figma.variables.createVariableCollection('openCal dark');
    DARK_COL.renameMode(DARK_COL.modes[0].modeId, 'Dark');
  }
  var existing = await figma.variables.getLocalVariablesAsync('COLOR');
  function find(name, col) {
    var v = existing.filter(function (x) { return x.name === name && x.variableCollectionId === col.id; })[0];
    return v || figma.variables.createVariable(name, col, 'COLOR');
  }
  function upsert(name, light, dark) {
    var v = find(name, COL);
    v.setValueForMode(LIGHT_ID, h.hex(light));
    if (DARK_ID) v.setValueForMode(DARK_ID, h.hex(dark));
    V[name] = v;
    if (DARK_COL) {
      var d = find(name, DARK_COL);
      d.setValueForMode(DARK_COL.modes[0].modeId, h.hex(dark));
      VD[name] = d;
    }
  }
  TOKENS.forEach(function (t) { upsert('theme/' + t, LIGHT[t], DARK[t]); });
  PEOPLE.forEach(function (p) {
    upsert('person/' + p[0], p[2], p[4]);
    upsert('person/' + p[0] + '-tint', p[3], p[5]);
  });
}

function palette(isDark) {
  var T = {};
  TOKENS.forEach(function (t) { T['theme/' + t] = isDark ? DARK[t] : LIGHT[t]; });
  PEOPLE.forEach(function (p) {
    T['person/' + p[0]] = isDark ? p[4] : p[2];
    T['person/' + p[0] + '-tint'] = isDark ? p[5] : p[3];
  });
  return T;
}

var LIGHT_CTX = null;
var DARK_CTX = null;

function solid(token, ctx) {
  var p = { type: 'SOLID', color: h.hex(ctx.T[token]) };
  var vars = ctx.V || V;
  if (ctx.bind && vars[token]) p = figma.variables.setBoundVariableForPaint(p, 'color', vars[token]);
  return [p];
}
function fill(node, token, ctx) { node.fills = solid(token, ctx); }
function stroke(node, token, ctx, weight) { node.strokes = solid(token, ctx); node.strokeWeight = weight || 1; }

function toHex(c) {
  function two(v) { var s = Math.round(v * 255).toString(16).toUpperCase(); return s.length < 2 ? '0' + s : s; }
  return '#' + two(c.r) + two(c.g) + two(c.b);
}
// Swaps the plain colors an SVG came in with for theme variables.
function rebind(node, map, ctx) {
  function swap(list) {
    return list.map(function (p) {
      if (p.type === 'SOLID') {
        var token = map[toHex(p.color)];
        if (token) return solid(token, ctx)[0];
      }
      return p;
    });
  }
  if ('fills' in node && Array.isArray(node.fills)) node.fills = swap(node.fills);
  if ('strokes' in node && Array.isArray(node.strokes)) node.strokes = swap(node.strokes);
  if ('children' in node) node.children.forEach(function (c) { rebind(c, map, ctx); });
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
  try { await figma.loadFontAsync({ family: 'JetBrains Mono', style: 'Medium' }); F.mono = 'JetBrains Mono'; F.monoStyle = 'Medium'; }
  catch (e) { F.mono = F.family; F.monoStyle = F.regular; }
}

function txt(parent, str, o, ctx) {
  var t = figma.createText();
  var mono = o.mono;
  t.fontName = mono ? { family: F.mono, style: F.monoStyle } : { family: F.family, style: F[o.weight || 'regular'] };
  t.characters = String(str);
  t.fontSize = o.size || 16;
  t.fills = solid(o.token || 'theme/text', ctx);
  if (o.width) { t.textAutoResize = 'HEIGHT'; t.resize(o.width, t.height); }
  if (o.align) t.textAlignHorizontal = o.align;
  if (parent) parent.appendChild(t);
  return t;
}

// An auto-layout frame. o.dir: 'H' or 'V'. Hugs its content unless o.w / o.h are given.
function al(parent, o, ctx) {
  var f = figma.createFrame();
  f.name = o.name || 'Group';
  f.layoutMode = o.dir === 'H' ? 'HORIZONTAL' : 'VERTICAL';
  f.itemSpacing = o.gap || 0;
  f.paddingLeft = f.paddingRight = (o.px !== undefined ? o.px : 0);
  f.paddingTop = f.paddingBottom = (o.py !== undefined ? o.py : 0);
  f.fills = [];
  if (o.fill) fill(f, o.fill, ctx);
  if (o.stroke) stroke(f, o.stroke, ctx, 1);
  f.cornerRadius = o.radius || 0;
  if (o.w || o.h) f.resize(o.w || 10, o.h || 10);
  var horizontal = o.dir === 'H';
  f.primaryAxisSizingMode = (horizontal ? o.w : o.h) ? 'FIXED' : 'AUTO';
  f.counterAxisSizingMode = (horizontal ? o.h : o.w) ? 'FIXED' : 'AUTO';
  if (o.align) f.counterAxisAlignItems = o.align;
  if (o.justify) f.primaryAxisAlignItems = o.justify;
  if (o.wrap) { f.layoutWrap = 'WRAP'; f.counterAxisSpacing = o.gap || 0; }
  f.clipsContent = false;
  if (parent) parent.appendChild(f);
  return f;
}

function circle(parent, size, token, ctx) {
  var e = figma.createEllipse();
  e.resize(size, size);
  fill(e, token, ctx);
  if (parent) parent.appendChild(e);
  return e;
}

// The only shadow in openCal: the selected switch segment.
function switchShadow(node) {
  node.effects = [{ type: 'DROP_SHADOW', color: { r: 0, g: 0, b: 0, a: 0.12 }, offset: { x: 0, y: 1 }, radius: 3, spread: 0, visible: true, blendMode: 'NORMAL' }];
}

// Boards may sit in a section, so this looks there too (removeNode is in lib.js).
function removeBoard(name) { removeNode(name); }

function board(name, title, note, ctx, isDark) {
  removeBoard(name);
  var b = al(null, { name: name, dir: 'V', gap: 28, px: 48, py: 48, w: BOARD_W, fill: 'theme/background' }, ctx);
  figma.currentPage.appendChild(b);
  if (isDark && DARK_ID) b.setExplicitVariableModeForCollection(COL, DARK_ID);
  if (!isDark) b.setExplicitVariableModeForCollection(COL, LIGHT_ID);
  var head = al(b, { name: 'Header', dir: 'H', gap: 16, align: 'MAX' }, ctx);
  head.layoutAlign = 'STRETCH';
  head.primaryAxisSizingMode = 'FIXED';
  head.primaryAxisAlignItems = 'SPACE_BETWEEN';
  txt(head, title, { size: 30, weight: 'xbold' }, ctx);
  if (note) txt(head, note, { size: 15, token: 'theme/muted' }, ctx);
  return b;
}

function tile(parent, caption, ctx, w, h) {
  var t = al(parent, { name: caption, dir: 'V', gap: 14, px: 24, py: 24, w: w, h: h, fill: 'theme/surface', radius: 20, align: 'CENTER', justify: 'CENTER' }, ctx);
  return t;
}
function caption(parent, str, ctx) { return txt(parent, str, { size: 13, weight: 'bold', token: 'theme/muted' }, ctx); }

// ---------- logo ----------

function drawMark(ctx, size) {
  var n = figma.createNodeFromSvg(MARK_SVG);
  rebind(n, { '#2F6FEB': 'theme/accent', '#FFFFFF': 'theme/onAccent' }, ctx);
  n.rescale(size / 64);
  n.fills = [];
  return n;
}

function drawAppIcon(ctx) {
  var f = al(null, { name: 'App icon', dir: 'H', w: 96, h: 96, fill: 'theme/accent', radius: 24, align: 'CENTER', justify: 'CENTER' }, ctx);
  var g = figma.createNodeFromSvg(APP_GLYPH_SVG);
  rebind(g, { '#FFFFFF': 'theme/onAccent' }, ctx);
  g.rescale(2.2);
  g.fills = [];
  f.appendChild(g);
  return f;
}

var COMP = {};

function buildLogo(b, ctx, isDark) {
  var row = al(b, { name: 'Logo row', dir: 'H', gap: 16 }, ctx);
  var t1 = tile(row, 'Mark', ctx, 260, 220);
  var t2 = tile(row, 'Wordmark', ctx, 420, 220);
  var t3 = tile(row, 'App icon', ctx, 340, 220);
  if (!isDark) {
    var mark = figma.createComponentFromNode(drawMark(ctx, 96));
    mark.name = 'Logo / Mark';
    t1.appendChild(mark);
    var word = al(null, { name: 'Logo / Wordmark', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
    var small = mark.createInstance();
    small.rescale(52 / 96);
    word.appendChild(small);
    txt(word, 'openCal', { size: 40, weight: 'xbold' }, ctx);
    var wordComp = figma.createComponentFromNode(word);
    t2.appendChild(wordComp);
    var app = figma.createComponentFromNode(drawAppIcon(ctx));
    app.name = 'Logo / App icon';
    t3.appendChild(app);
    COMP.mark = mark; COMP.word = wordComp; COMP.app = app;
  } else if (DARK_ID) {
    t1.appendChild(COMP.mark.createInstance());
    t2.appendChild(COMP.word.createInstance());
    t3.appendChild(COMP.app.createInstance());
  } else {
    t1.appendChild(drawMark(ctx, 96));
    var w2 = al(t2, { name: 'Wordmark', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
    w2.appendChild(drawMark(ctx, 52));
    txt(w2, 'openCal', { size: 40, weight: 'xbold' }, ctx);
    t3.appendChild(drawAppIcon(ctx));
  }
  caption(t1, 'Mark', ctx);
  caption(t2, 'Wordmark', ctx);
  caption(t3, 'App icon', ctx);
  txt(b, 'Leave clear space around the logo equal to the height of the binder tab. Always a capital C in openCal. Never recolor the logo with a person color.', { size: 15, token: 'theme/muted', width: BOARD_W - 96 }, ctx);
}

// ---------- colors ----------

function swatch(parent, token, isDark) {
  var s = figma.createFrame();
  s.name = token;
  s.resize(28, 28);
  s.cornerRadius = 8;
  if (isDark && DARK_ID) {
    s.setExplicitVariableModeForCollection(COL, DARK_ID);
    s.fills = solid(token, LIGHT_CTX);
  } else {
    s.fills = solid(token, isDark ? DARK_CTX : LIGHT_CTX);
  }
  stroke(s, 'theme/line', LIGHT_CTX, 1);
  parent.appendChild(s);
  return s;
}

function buildColors(b, ctx) {
  var table = al(b, { name: 'Theme colors', dir: 'V', gap: 0, px: 28, py: 20, fill: 'theme/surface', radius: 20 }, ctx);
  table.layoutAlign = 'STRETCH';
  var cols = [190, 230, 230, 380];
  function row(cells, header) {
    var r = al(table, { name: header ? 'Header' : 'Row', dir: 'H', gap: 0, h: header ? 40 : 48, align: 'CENTER' }, ctx);
    r.layoutAlign = 'STRETCH';
    r.counterAxisSizingMode = 'FIXED';
    for (var i = 0; i < cells.length; i++) {
      var c = al(r, { name: 'cell', dir: 'H', gap: 10, w: cols[i], h: header ? 40 : 48, align: 'CENTER' }, ctx);
      cells[i](c);
    }
    if (!header) {
      var line = figma.createRectangle();
      line.resize(BOARD_W - 152, 1);
      fill(line, 'theme/line', ctx);
      table.appendChild(line);
    }
  }
  row([
    function (c) { txt(c, 'Token', { size: 13, weight: 'bold', token: 'theme/muted' }, ctx); },
    function (c) { txt(c, 'Light', { size: 13, weight: 'bold', token: 'theme/muted' }, ctx); },
    function (c) { txt(c, 'Dark', { size: 13, weight: 'bold', token: 'theme/muted' }, ctx); },
    function (c) { txt(c, 'Used for', { size: 13, weight: 'bold', token: 'theme/muted' }, ctx); }
  ], true);
  TOKENS.forEach(function (t) {
    row([
      function (c) { txt(c, 'theme/' + t, { size: 15, weight: 'bold' }, ctx); },
      function (c) { swatch(c, 'theme/' + t, false); txt(c, LIGHT[t], { size: 13, mono: true }, ctx); },
      function (c) { swatch(c, 'theme/' + t, true); txt(c, DARK[t], { size: 13, mono: true }, ctx); },
      function (c) { txt(c, USE[t], { size: 15, token: 'theme/muted' }, ctx); }
    ], false);
  });
}

function buildPeople(b, ctx) {
  var grid = al(b, { name: 'Person colors', dir: 'H', gap: 12, w: BOARD_W - 96, wrap: true }, ctx);
  grid.primaryAxisSizingMode = 'FIXED';
  grid.counterAxisSizingMode = 'AUTO';
  PEOPLE.forEach(function (p) {
    var card = al(grid, { name: p[1], dir: 'V', gap: 0, w: 267, radius: 16 }, ctx);
    card.clipsContent = true;
    stroke(card, 'theme/line', ctx, 1);
    [['Light', p[2], p[3], false], ['Dark', p[4], p[5], true]].forEach(function (m) {
      m = [null, m[0], m[1], m[2], m[3]];
      var half = al(card, { name: m[1], dir: 'V', gap: 8, px: 16, py: 16, w: 267 }, ctx);
      var hctx = m[4] ? DARK_CTX : LIGHT_CTX;
      if (m[4] && DARK_ID) half.setExplicitVariableModeForCollection(COL, DARK_ID);
      fill(half, 'person/' + p[0] + '-tint', hctx);
      var top = al(half, { name: 'Name', dir: 'H', gap: 8, align: 'CENTER' }, hctx);
      circle(top, 14, 'person/' + p[0], hctx);
      txt(top, p[1] + ' ' + m[1].toLowerCase(), { size: 16, weight: 'xbold' }, hctx);
      txt(half, 'dot ' + m[2] + '   tint ' + m[3], { size: 12, mono: true }, hctx);
    });
  });
  txt(b, 'Each person picks one color. The dot marks them and the tint fills their events. Variables: person/<name> and person/<name>-tint.', { size: 15, token: 'theme/muted', width: BOARD_W - 96 }, ctx);
}

function buildType(b, ctx) {
  var card = al(b, { name: 'Type scale', dir: 'V', gap: 14, px: 28, py: 24, fill: 'theme/surface', radius: 20 }, ctx);
  card.layoutAlign = 'STRETCH';
  [
    ['9:41', 56, 'xbold', 'Clock, 56 ExtraBold'],
    ['December 2026', 30, 'xbold', 'Title, 30 ExtraBold'],
    ['Tuesday, December 1', 20, 'xbold', 'Heading, 20 ExtraBold'],
    ['22', 22, 'xbold', 'Day number, 22 ExtraBold'],
    ['Soccer practice', 16, 'bold', 'Event, 16 Bold'],
    ['Body text in settings and dialogs', 16, 'regular', 'Body, 16 Regular'],
    ['Riverside Park', 13, 'bold', 'Label, 13 Bold, muted'],
    ['TUE', 13, 'xbold', 'Weekday label, 13 ExtraBold, muted']
  ].forEach(function (s) {
    var r = al(card, { name: s[3], dir: 'H', gap: 16, align: 'CENTER' }, ctx);
    r.layoutAlign = 'STRETCH';
    r.primaryAxisSizingMode = 'FIXED';
    r.primaryAxisAlignItems = 'SPACE_BETWEEN';
    txt(r, s[0], { size: s[1], weight: s[2], token: s[3].indexOf('muted') >= 0 ? 'theme/muted' : 'theme/text' }, ctx);
    txt(r, s[3], { size: 13, weight: 'bold', token: 'theme/muted' }, ctx);
  });
  txt(card, 'Nothing below 12 px. Weekday names short and uppercase, everything else in sentence case. Times short, like 5:30 PM. Titles end in an ellipsis after two lines.', { size: 15, token: 'theme/muted', width: BOARD_W - 152 }, ctx);
  var shape = al(b, { name: 'Shape and spacing', dir: 'H', gap: 20, px: 28, py: 24, fill: 'theme/surface', radius: 20, align: 'MAX' }, ctx);
  shape.layoutAlign = 'STRETCH';
  [[8, 64], [12, 64], [14, 64], [20, 64], [999, 120]].forEach(function (r) {
    var col = al(shape, { name: 'Radius ' + r[0], dir: 'V', gap: 6, align: 'CENTER' }, ctx);
    var sq = figma.createRectangle();
    sq.resize(r[1], 64);
    sq.cornerRadius = r[0] === 999 ? 32 : r[0];
    fill(sq, 'person/blue-tint', ctx);
    col.appendChild(sq);
    txt(col, r[0] === 999 ? 'pill' : 'radius ' + r[0], { size: 12, weight: 'bold', token: 'theme/muted' }, ctx);
  });
  txt(shape, 'Radius 8 for swatches and small chips, 12 to 14 for cards and cells, 20 for columns and panels, pill for buttons, switches and all-day events.\nSpacing steps 4, 8, 12, 16, 24, 32.\nTouch targets at least 48 px.\nFlat: depth comes from surface on background. Borders are 1 px theme/line, used sparingly.\nFont: ' + F.family + '.', { size: 15, token: 'theme/muted', width: 420 }, ctx);
}

// ---------- icons ----------

function drawIcon(ctx, body) {
  var svg = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#16181D" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">' + body + '</svg>';
  var n = figma.createNodeFromSvg(svg);
  rebind(n, { '#16181D': 'theme/text' }, ctx);
  n.fills = [];
  return n;
}

function buildIcons(b, ctx, isDark) {
  var grid = al(b, { name: 'Icons', dir: 'H', gap: 12, w: BOARD_W - 96, wrap: true }, ctx);
  grid.primaryAxisSizingMode = 'FIXED';
  grid.counterAxisSizingMode = 'AUTO';
  COMP.icons = COMP.icons || {};
  ICONS.forEach(function (ic) {
    var cell = al(grid, { name: ic[0], dir: 'V', gap: 10, w: 126, h: 108, fill: 'theme/surface', radius: 14, align: 'CENTER', justify: 'CENTER' }, ctx);
    var node;
    if (!isDark) {
      node = figma.createComponentFromNode(drawIcon(ctx, ic[1]));
      node.name = 'Icon / ' + ic[0];
      COMP.icons[ic[0]] = node;
    } else if (DARK_ID) {
      node = COMP.icons[ic[0]].createInstance();
    } else {
      node = drawIcon(ctx, ic[1]);
    }
    cell.appendChild(node);
    node.rescale(32 / 24);
    caption(cell, ic[0], ctx);
  });
  txt(b, '24 px grid, 1.75 stroke, round ends. Shown at 32 px. Stroke uses theme/text so icons follow the mode.', { size: 15, token: 'theme/muted', width: BOARD_W - 96 }, ctx);
}

// ---------- symbols ----------

function personKey(name) {
  for (var i = 0; i < HOUSEHOLD.length; i++) if (HOUSEHOLD[i][0] === name) return HOUSEHOLD[i][1];
  return 'blue';
}

var SYMBOLS = [
  ['Person bubble', function (ctx) {
    var f = al(null, { name: 'Person bubble', dir: 'H', w: 52, h: 52, radius: 26, fill: 'person/blue', align: 'CENTER', justify: 'CENTER' }, ctx);
    txt(f, 'A', { size: 20, weight: 'xbold', token: 'theme/onAccent' }, ctx);
    return f;
  }],
  ['Event card', function (ctx) {
    var f = al(null, { name: 'Event card', dir: 'V', gap: 2, px: 12, py: 10, w: 240, fill: 'person/blue-tint', radius: 14 }, ctx);
    txt(f, '10:00 AM', { size: 12, weight: 'xbold', token: 'theme/muted' }, ctx);
    var r = al(f, { name: 'Title', dir: 'H', gap: 8, align: 'CENTER' }, ctx);
    circle(r, 10, 'person/blue', ctx);
    txt(r, 'Dentist', { size: 16, weight: 'bold' }, ctx);
    txt(f, 'Smile Dental', { size: 13, weight: 'bold', token: 'theme/muted' }, ctx);
    return f;
  }],
  ['Event card / past', null, { from: 'Event card', opacity: 0.6, note: 'Past events today: 60% opacity' }],
  ['All-day pill', function (ctx) {
    var f = al(null, { name: 'All-day pill', dir: 'H', px: 14, py: 7, fill: 'person/amber', radius: 999 }, ctx);
    txt(f, 'Grandma visiting', { size: 14, weight: 'xbold', token: 'theme/onAccent' }, ctx);
    return f;
  }],
  ['More chip', function (ctx) {
    var f = al(null, { name: 'More chip', dir: 'H', px: 10, py: 4, fill: 'theme/raised', radius: 999 }, ctx);
    txt(f, '+3 more', { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
    return f;
  }],
  ['Day header / today', function (ctx) {
    var f = al(null, { name: 'Day header / today', dir: 'V', gap: 4, align: 'CENTER' }, ctx);
    txt(f, 'TUE', { size: 13, weight: 'xbold', token: 'theme/accent' }, ctx);
    var c = al(f, { name: 'Date', dir: 'H', w: 44, h: 44, radius: 22, fill: 'theme/accent', align: 'CENTER', justify: 'CENTER' }, ctx);
    txt(c, '1', { size: 22, weight: 'xbold', token: 'theme/onAccent' }, ctx);
    return f;
  }],
  ['Day header', function (ctx) {
    var f = al(null, { name: 'Day header', dir: 'V', gap: 4, align: 'CENTER' }, ctx);
    txt(f, 'WED', { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
    var c = al(f, { name: 'Date', dir: 'H', w: 44, h: 44, align: 'CENTER', justify: 'CENTER' }, ctx);
    txt(c, '2', { size: 22, weight: 'xbold' }, ctx);
    return f;
  }],
  ['View switch', function (ctx) {
    var f = al(null, { name: 'View switch', dir: 'H', gap: 4, px: 4, py: 4, fill: 'theme/raised', radius: 999 }, ctx);
    ['Day', 'Week', 'Month'].forEach(function (label) {
      var on = label === 'Week';
      var s = al(f, { name: label, dir: 'H', px: 18, h: 44, radius: 999, align: 'CENTER', fill: on ? 'theme/surface' : null }, ctx);
      s.counterAxisSizingMode = 'FIXED';
      if (on) switchShadow(s);
      txt(s, label, { size: 15, weight: 'xbold', token: on ? 'theme/text' : 'theme/muted' }, ctx);
    });
    return f;
  }],
  ['Theme switch', function (ctx) {
    var f = al(null, { name: 'Theme switch', dir: 'H', gap: 4, px: 4, py: 4, fill: 'theme/raised', radius: 999 }, ctx);
    ['Auto', 'Light', 'Dark'].forEach(function (label) {
      var on = label === 'Auto';
      var s = al(f, { name: label, dir: 'H', px: 18, h: 44, radius: 999, align: 'CENTER', fill: on ? 'theme/surface' : null }, ctx);
      s.counterAxisSizingMode = 'FIXED';
      if (on) switchShadow(s);
      txt(s, label, { size: 15, weight: 'xbold', token: on ? 'theme/text' : 'theme/muted' }, ctx);
    });
    return f;
  }],
  ['Button / primary', function (ctx) {
    var f = al(null, { name: 'Button / primary', dir: 'H', px: 22, h: 48, radius: 999, fill: 'theme/accent', align: 'CENTER' }, ctx);
    f.counterAxisSizingMode = 'FIXED';
    txt(f, 'Add calendar', { size: 15, weight: 'xbold', token: 'theme/onAccent' }, ctx);
    return f;
  }],
  ['Button / secondary', function (ctx) {
    var f = al(null, { name: 'Button / secondary', dir: 'H', px: 22, h: 48, radius: 999, fill: 'theme/raised', align: 'CENTER' }, ctx);
    f.counterAxisSizingMode = 'FIXED';
    txt(f, 'Cancel', { size: 15, weight: 'xbold' }, ctx);
    return f;
  }],
  ['Button / pressed', null, { from: 'Button / primary', scale: 0.92, note: 'Pressed: 92% scale for 100 ms' }],
  ['Button / disabled', null, { from: 'Button / primary', opacity: 0.4, note: 'Disabled: 40% opacity' }],
  ['Icon button', function (ctx) {
    var f = al(null, { name: 'Icon button', dir: 'H', w: 52, h: 52, radius: 26, fill: 'theme/raised', align: 'CENTER', justify: 'CENTER' }, ctx);
    var icon = ctx === LIGHT_CTX && COMP.icons && COMP.icons.settings ? COMP.icons.settings.createInstance() : drawIcon(ctx, ICONS[8][1]);
    f.appendChild(icon);
    return f;
  }],
  ['Sync status', function (ctx) {
    var f = al(null, { name: 'Sync status', dir: 'V', gap: 8 }, ctx);
    [['theme/success', 'Synced 2 min ago'], ['theme/muted', 'Syncing\u2026'], ['theme/warning', 'Last sync 3 hours ago'], ['theme/warning', 'Offline'], ['theme/error', 'Could not reach calendar']].forEach(function (s) {
      var r = al(f, { name: s[1], dir: 'H', gap: 8, align: 'CENTER' }, ctx);
      circle(r, 10, s[0], ctx);
      txt(r, s[1], { size: 14, weight: 'bold' }, ctx);
    });
    return f;
  }],
  ['Now line', function (ctx) {
    var f = al(null, { name: 'Now line', dir: 'H', gap: 0, w: 300, h: 12, align: 'CENTER' }, ctx);
    f.counterAxisSizingMode = 'FIXED';
    circle(f, 12, 'theme/accent', ctx);
    var line = figma.createRectangle();
    line.name = 'Line';
    line.resize(288, 2);
    fill(line, 'theme/accent', ctx);
    f.appendChild(line);
    return f;
  }],
  ['Source chip', function (ctx) {
    var f = al(null, { name: 'Source chips', dir: 'H', gap: 8 }, ctx);
    ['Proton', 'Google', 'Share link'].forEach(function (s) {
      var c = al(f, { name: s, dir: 'H', px: 12, py: 5, fill: 'theme/raised', radius: 999 }, ctx);
      txt(c, s, { size: 13, weight: 'xbold' }, ctx);
    });
    return f;
  }]
];

// The household row: one Person bubble per person, each an instance with its own color and initial.
// Shown: a ring of 3 px surface plus 2 px dot color. Hidden (the last person here): 40% opacity, no ring.
function bubbleRow(parent, ctx, isDark) {
  var row = al(parent, { name: 'Household', dir: 'H', gap: 6 }, ctx);
  HOUSEHOLD.forEach(function (p, i) {
    var hidden = i === HOUSEHOLD.length - 1;
    var col = al(row, { name: p[0], dir: 'V', gap: 6, align: 'CENTER' }, ctx);
    var holder = al(col, { name: hidden ? 'Hidden' : 'Shown', dir: 'H', w: 54, h: 54, radius: 27, align: 'CENTER', justify: 'CENTER' }, ctx);
    if (!hidden) {
      fill(holder, 'theme/surface', ctx);
      stroke(holder, 'person/' + p[1], ctx, 2);
      holder.strokeAlign = 'INSIDE';
    } else {
      holder.opacity = 0.4;
    }
    var b;
    if (COMP.symbols && COMP.symbols['Person bubble'] && (!isDark || DARK_ID)) b = COMP.symbols['Person bubble'].createInstance();
    else b = SYMBOLS[0][1](ctx);
    b.fills = solid('person/' + p[1], ctx);
    var t = b.findOne(function (n) { return n.type === 'TEXT'; });
    if (t) t.characters = p[0].charAt(0);
    b.rescale(44 / 52);
    holder.appendChild(b);
    txt(col, hidden ? p[0] + ', hidden' : p[0], { size: 12, weight: 'bold' }, ctx);
  });
  return row;
}

function symbolBuilder(name) {
  for (var i = 0; i < SYMBOLS.length; i++) if (SYMBOLS[i][0] === name) return SYMBOLS[i][1];
  return null;
}

function buildSymbols(b, ctx, isDark) {
  var grid = al(b, { name: 'Symbols', dir: 'H', gap: 16, w: BOARD_W - 96, wrap: true }, ctx);
  grid.primaryAxisSizingMode = 'FIXED';
  grid.counterAxisSizingMode = 'AUTO';
  COMP.symbols = COMP.symbols || {};
  SYMBOLS.forEach(function (s) {
    var cell = al(grid, { name: s[0], dir: 'V', gap: 14, px: 20, py: 20, w: 356, h: 220, fill: 'theme/surface', radius: 20 }, ctx);
    caption(cell, s[0], ctx);
    var node;
    if (s[2]) {
      // A state of another symbol: an instance of it (or a fresh copy without a Dark mode), with the state applied.
      var d = s[2];
      if (!isDark || DARK_ID) node = COMP.symbols[d.from].createInstance();
      else node = symbolBuilder(d.from)(ctx);
      if (d.opacity) node.opacity = d.opacity;
      if (d.scale) node.rescale(d.scale);
      cell.appendChild(node);
      caption(cell, d.note, ctx);
      return;
    }
    if (s[0] === 'Person bubble') {
      // The master lives on the "Component masters" shelf; both boards show instances.
      bubbleRow(cell, ctx, isDark);
      return;
    }
    if (!isDark) {
      node = figma.createComponentFromNode(s[1](ctx));
      node.name = s[0];
      COMP.symbols[s[0]] = node;
    } else if (DARK_ID) {
      node = COMP.symbols[s[0]].createInstance();
    } else {
      node = s[1](ctx);
    }
    cell.appendChild(node);
  });
}

// ---------- design rules ----------

// The design methodology from docs/ui-ux.md. Not numbered: there is no order to them.
var PRINCIPLES = [
  ['Glanceable first', 'Someone walking past sees today and what is next in under two seconds. Everything else is one tap away.'],
  ['People, not calendars', 'Color means a person. Never color by calendar account or service.'],
  ['Design in Figma, then build', 'Every screen is drawn in light and dark and approved before code. Code matches the frame.'],
  ['Touch only', 'No hover-only actions, every target at least 48 px, one gesture per action.'],
  ['Calm by default', 'No badges, pop-ups or alerts unless something is wrong. Motion is short and purposeful.'],
  ['Same idea, day and night', 'Dark mode is the same layout with night colors, never a different design.'],
  ['Test from across the room', 'Check every screen on a 10 inch screen from 2 meters before release.']
];

var BUILD_RULES = [
  ['Design first, in Figma', 'Anything new that people will see starts here as a frame in light and dark, built by the scripts in design/figma. Check it against the list below, then the owner approves the exported PNGs before any code is written. The code matches the frame.']
];

// pattern, what to do instead
var AVOID = [
  ['Arrows on every button', 'Keep arrows for real navigation, like Back and Forward'],
  ['Dots between words', 'Use spacing or a short list'],
  ['Eyebrow labels above headings', 'Only when they add real context'],
  ['Cream or beige backgrounds', 'Use theme/background'],
  ['One italic word in a headline', 'Nunito, no italic styling'],
  ['Sparkle icons', 'Not in our icon set'],
  ['Everything inside a card', 'Cards are for events and panels; group the rest with spacing'],
  ['The word "quiet"', 'Say what actually happens'],
  ['Numbered sections', 'Number only real steps'],
  ['Pulsing green dots', 'Status dots stay still'],
  ['Blurry glows behind content', 'Depth comes from surfaces'],
  ['Serif headings in a sans design', 'One family, Nunito'],
  ['Colored left borders', 'Use the person tint or a dot'],
  ['Three icon cards in a row', 'Lay content out for what it is'],
  ['A pill badge above the headline', 'Let the title stand alone'],
  ['The word "real"', 'Drop it'],
  ['Made up stats', 'Only numbers we can back up'],
  ['Two word slogans', 'Write a plain sentence'],
  ['Sections fading in on scroll', 'Content is there right away'],
  ['Dithering or grain', 'Clean fills only']
];

function buildRules(b, ctx) {
  var W = BOARD_W - 96;
  var ph = al(b, { name: 'Principles header', dir: 'V', gap: 6 }, ctx);
  txt(ph, 'Principles', { size: 20, weight: 'xbold' }, ctx);
  var plist = al(b, { name: 'Principles', dir: 'V', w: W }, ctx);
  plist.primaryAxisSizingMode = 'AUTO';
  PRINCIPLES.forEach(function (pr) {
    var row = al(plist, { name: pr[0], dir: 'H', gap: 24, py: 10, align: 'CENTER' }, ctx);
    row.layoutAlign = 'STRETCH';
    row.primaryAxisSizingMode = 'FIXED';
    txt(row, pr[0], { size: 16, weight: 'bold', width: 380 }, ctx);
    txt(row, pr[1], { size: 16, token: 'theme/muted', width: W - 404 }, ctx);
  });

  var build = al(b, { name: 'How we build', dir: 'H', gap: 48, w: W }, ctx);
  build.primaryAxisSizingMode = 'FIXED';
  BUILD_RULES.forEach(function (r) {
    var col = al(build, { name: r[0], dir: 'V', gap: 8 }, ctx);
    txt(col, r[0], { size: 20, weight: 'xbold' }, ctx);
    txt(col, r[1], { size: 16, token: 'theme/muted', width: W }, ctx);
  });

  var head = al(b, { name: 'Use sparingly header', dir: 'V', gap: 6 }, ctx);
  txt(head, 'Use sparingly', { size: 20, weight: 'xbold' }, ctx);
  txt(head, 'These show up so often in AI made designs that they make a product look generic. One or two on purpose is fine. Reaching for them by habit is not.', { size: 16, token: 'theme/muted', width: W }, ctx);

  var list = al(b, { name: 'Use sparingly', dir: 'V', w: W }, ctx);
  list.primaryAxisSizingMode = 'AUTO';
  AVOID.forEach(function (a, i) {
    var row = al(list, { name: a[0], dir: 'H', gap: 24, py: 12, align: 'CENTER' }, ctx);
    row.layoutAlign = 'STRETCH';
    row.primaryAxisSizingMode = 'FIXED';
    txt(row, a[0], { size: 16, weight: 'bold', width: 380 }, ctx);
    txt(row, a[1], { size: 16, token: 'theme/muted', width: W - 404 }, ctx);
    if (i < AVOID.length - 1) {
      var line = figma.createRectangle();
      line.name = 'Divider';
      line.resize(W, 1);
      fill(line, 'theme/line', ctx);
      list.appendChild(line);
      line.layoutAlign = 'STRETCH';
    }
  });
}

// ---------- run ----------

await loadFonts();
await h.page(PAGE);
await ensureVariables();
// Boards from earlier runs that have since been renamed.
['Logo · light', 'Logo · dark', 'Icons · light', 'Icons · dark', 'Symbols · light', 'Symbols · dark'].forEach(removeBoard);
LIGHT_CTX = { T: palette(false), bind: true };
DARK_CTX = DARK_ID ? { T: palette(true), bind: true } : { T: palette(true), bind: true, V: VD };

var DARK_NOTE = DARK_ID ? 'Instances, Dark mode' : 'Bound to the "openCal dark" variables';

var logoL = board('Light logo', 'Light logo', 'Mark, wordmark and app icon', LIGHT_CTX, false);
buildLogo(logoL, LIGHT_CTX, false);
var logoD = board('Dark logo', 'Dark logo', DARK_NOTE, DARK_CTX, true);
buildLogo(logoD, DARK_CTX, true);

var colors = board('Theme colors', 'Theme colors', DARK_ID ? 'Variables: theme/<token>, Light and Dark modes' : 'Variables: theme/<token> in "openCal" and "openCal dark"', LIGHT_CTX, false);
buildColors(colors, LIGHT_CTX);
var people = board('Person colors', 'Person colors', 'Light on top, dark below', LIGHT_CTX, false);
buildPeople(people, LIGHT_CTX);

var typeL = board('Type and shape', 'Type and shape', 'Friendly, rounded, easy to read from across the room', LIGHT_CTX, false);
buildType(typeL, LIGHT_CTX);

var iconsL = board('Light icons', 'Light icons', ICONS.length + ' components', LIGHT_CTX, false);
buildIcons(iconsL, LIGHT_CTX, false);
var iconsD = board('Dark icons', 'Dark icons', DARK_NOTE, DARK_CTX, true);
buildIcons(iconsD, DARK_CTX, true);

// Masters of components that the boards only show as instances live on a shelf below.
removeBoard('Component masters');
var shelf = al(null, { name: 'Component masters', dir: 'H', gap: 24, px: 48, py: 48, fill: 'theme/background', align: 'CENTER' }, LIGHT_CTX);
figma.currentPage.appendChild(shelf);
shelf.setExplicitVariableModeForCollection(COL, LIGHT_ID);
txt(shelf, 'Component masters', { size: 20, weight: 'xbold' }, LIGHT_CTX);
var bubbleComp = figma.createComponentFromNode(SYMBOLS[0][1](LIGHT_CTX));
bubbleComp.name = 'Person bubble';
shelf.appendChild(bubbleComp);
COMP.symbols = { 'Person bubble': bubbleComp };

var symL = board('Light symbols', 'Light symbols', 'Reusable pieces for every screen', LIGHT_CTX, false);
buildSymbols(symL, LIGHT_CTX, false);
var symD = board('Dark symbols', 'Dark symbols', DARK_NOTE, DARK_CTX, true);
buildSymbols(symD, DARK_CTX, true);

var rulesB = board('Design rules', 'Design rules', 'Principles, how we build, and what to use sparingly', LIGHT_CTX, false);
buildRules(rulesB, LIGHT_CTX);

// Each board goes into its section on the page, top to bottom (lib.js).
layoutFoundations();

var names = [
  [logoL, 'logo-light.png'], [logoD, 'logo-dark.png'], [colors, 'theme-colors.png'], [people, 'person-colors.png'],
  [typeL, 'type-and-shape.png'], [iconsL, 'icons-light.png'], [iconsD, 'icons-dark.png'], [symL, 'symbols-light.png'], [symD, 'symbols-dark.png'], [rulesB, 'design-rules.png']
];
var saved = [];
for (var i = 0; i < names.length; i++) {
  var out = await exportPng(names[i][0], names[i][1], 1);
  if (out) saved.push(out);
}
figma.viewport.scrollAndZoomIntoView(figma.currentPage.children);
return { page: PAGE, darkMode: !!DARK_ID, font: F.family, exported: saved.length };
