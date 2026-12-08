// openCal installer: the small desktop app (Mac, Windows, Linux) that makes an SD card for the
// Pi (issue #79). It reuses the wall's Svelte screens, so it reuses the wall's designs too:
//
// - Wi-Fi and calendars are the wall's own frames ("Setup /" from setup.js, "Sign in /" from
//   signin.js), copied here unchanged. On a computer the real keyboard is used, so the copies
//   hide the on-screen keyboard. Run setup.js and signin.js first; re-run this after changing them.
// - Only the steps the wall doesn't have are drawn here: welcome, choose your SD card, erase,
//   writing, done, and their errors. They use the wall's layout: the same 1280 x 800 frame,
//   top bar, words on the left and the thing to choose on the right.
//
// The installer has its own page, "openCal / Installer", laid out here rather than by organize().
// The window's title bar is drawn by the computer, so it isn't drawn here.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js installer.js --out out --file openCal
//
// Order: welcome -> choose your SD card -> Wi-Fi (optional) -> calendars (optional) -> erase this
// card? -> the computer's own admin prompt -> writing (download, write, check, add Wi-Fi and
// calendars) -> done.

var INSTALLER_PAGE = 'openCal / Installer';
var LEFT_W = 430;
var BODY_GAP = 80;
var RIGHT_W = W - PX * 2 - LEFT_W - BODY_GAP;
var VERSION = '1.2.0';
var CARD = ['SanDisk Ultra', '32 GB, in a USB card reader'];
var CARD_2 = ['SD card', '16 GB, in the built-in reader'];

// Two shapes the wall's icon set doesn't have yet, drawn to the same 24 grid and 1.75 stroke.
// If the design is approved they move into ICONS in foundations.js as "sd card" and "download".
var GLYPHS = {
  'sd card': '<path d="M6 21.5a2 2 0 0 1-2-2V7l4.5-4.5H18a2 2 0 0 1 2 2v15a2 2 0 0 1-2 2Z"/><path d="M10 6.5v3.5M13 6.5v3.5M16 6.5v3.5"/>',
  download: '<path d="M12 4v11M7 10.5l5 5 5-5"/><path d="M4.5 16.5v1.5a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-1.5"/>'
};

function glyph(parent, name, size, token, ctx) {
  var n = figma.createNodeFromSvg('<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" xmlns="http://www.w3.org/2000/svg">' + GLYPHS[name] + '</svg>');
  n.name = 'Icon / ' + name;
  n.fills = [];
  n.findAll(function (c) { return 'strokes' in c && c.strokes.length; }).forEach(function (c) { c.strokes = solid(token || 'theme/text', ctx); });
  if (size && size !== 24) n.rescale(size / 24);
  if (parent) parent.appendChild(n);
  return n;
}
function anyIcon(parent, name, size, token, ctx) {
  return GLYPHS[name] ? glyph(parent, name, size, token, ctx) : icon(parent, name, size, token, ctx);
}

function appIcon(parent, size) {
  var a = COMP['Logo / App icon'].createInstance();
  a.rescale(size / a.width);
  parent.appendChild(a);
  return a;
}

function dangerButton(parent, str, ctx) {
  var b = al(parent, { name: 'Button: ' + str, dir: 'H', gap: 8, px: 26, h: 52, radius: 999, align: 'CENTER', fill: 'theme/error' }, ctx);
  b.counterAxisSizingMode = 'FIXED';
  icon(b, 'remove', 22, 'theme/onAccent', ctx);
  txt(b, str, { size: 16, weight: 'xbold', token: 'theme/onAccent' }, ctx);
  return b;
}

// ---------- the wall's layout ----------

// step: 1 to 5 shows "Step n of 5" (real steps, so a number is right). 0 shows nothing.
function win(name, step, back, ctx) {
  var f = screen(name, ctx, 0);
  var t = al(f, { name: 'Top bar', dir: 'H', gap: 16, h: 52, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(t);
  t.counterAxisSizingMode = 'FIXED';
  var l = al(t, { name: 'Back and title', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  if (back) {
    iconButton(l, 'back', 'Back', ctx);
    txt(l, 'Make an SD card', { size: 18, weight: 'xbold', token: 'theme/muted' }, ctx);
  } else {
    appIcon(l, 40);
    txt(l, 'openCal', { size: 24, weight: 'xbold' }, ctx);
  }
  if (step) txt(t, 'Step ' + step + ' of 5', { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
  var b = al(f, { name: 'Body', dir: 'H', gap: BODY_GAP, w: W - PX * 2, h: H - PY * 2 - 52 }, ctx);
  b.counterAxisAlignItems = 'CENTER';
  var left = al(b, { name: 'Words', dir: 'V', gap: 16, w: LEFT_W }, ctx);
  var right = al(b, { name: 'Controls', dir: 'V', gap: 12, w: RIGHT_W }, ctx);
  return { frame: f, left: left, right: right };
}

function words(parent, title, text, ctx) {
  para(parent, title, LEFT_W, { size: 36, weight: 'xbold', lineHeight: 44 }, ctx).name = 'Title';
  para(parent, text, LEFT_W, { size: 17, token: 'theme/muted', lineHeight: 26 }, ctx);
}

function hint(parent, iconName, text, token, ctx, width) {
  var r = al(parent, { name: 'Hint', dir: 'H', gap: 10, align: 'MIN' }, ctx);
  anyIcon(r, iconName, 20, token, ctx);
  para(r, text, (width || LEFT_W) - 30, { size: 15, weight: 'bold', token: token, lineHeight: 21 }, ctx);
  return r;
}

function buttons(parent, list, ctx) {
  space(parent, 1, 8);
  var r = al(parent, { name: 'Buttons', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  list.forEach(function (b) {
    if (b[1] === 'danger') dangerButton(r, b[0], ctx);
    else button(r, b[0], b[1], ctx, b[2]);
  });
  return r;
}

function radio(parent, on, ctx) {
  var r = al(parent, { name: on ? 'Chosen' : 'Not chosen', dir: 'H', w: 26, h: 26, radius: 13, align: 'CENTER', justify: 'CENTER', fill: on ? 'theme/accent' : 'theme/surface' }, ctx);
  if (on) circle(r, 10, 'theme/onAccent', ctx);
  else { stroke(r, 'theme/muted', ctx, 2); r.strokeAlign = 'INSIDE'; }
  return r;
}

// A row to choose. state: 'on', 'off', 'disabled' or 'error'.
function option(parent, o, ctx) {
  var r = al(parent, { name: o.title, dir: 'H', gap: 18, px: 20, py: 18, radius: 18, align: 'CENTER', fill: 'theme/surface' }, ctx);
  stretch(r);
  if (o.state === 'on' || o.state === 'error') { stroke(r, o.state === 'on' ? 'theme/accent' : 'theme/error', ctx, 2); r.strokeAlign = 'INSIDE'; }
  var rd = radio(r, o.state === 'on', ctx);
  var ic = o.icon ? anyIcon(r, o.icon, 26, o.state === 'disabled' || o.state === 'error' ? 'theme/muted' : null, ctx) : null;
  var w = al(r, { name: 'Words', dir: 'V', gap: 4 }, ctx);
  w.layoutGrow = 1;
  var t = txt(w, o.title, { size: 19, weight: 'xbold' }, ctx);
  var n = clip(txt(w, o.note, { size: 15, weight: 'bold', token: 'theme/muted' }, ctx), 2);
  if (o.problem) {
    var p = al(w, { name: 'Problem', dir: 'H', gap: 6, align: 'CENTER' }, ctx);
    icon(p, 'problem', 18, 'theme/error', ctx);
    txt(p, o.problem, { size: 15, weight: 'xbold', token: 'theme/error' }, ctx);
  }
  // Fade what can't be picked, but keep the reason at full strength.
  if (o.state === 'disabled') [rd, ic, t, n].forEach(function (c) { if (c) c.opacity = 0.6; });
  return r;
}

// The steps while writing, as in the wall's Wi-Fi steps. steps: [state, words, progress, line]
function mark(parent, state, ctx) {
  var token = state === 'done' ? 'theme/success' : (state === 'now' ? 'theme/accent' : (state === 'failed' ? 'theme/error' : 'theme/raised'));
  var m = al(parent, { name: 'Mark', dir: 'H', w: 36, h: 36, radius: 18, align: 'CENTER', justify: 'CENTER', fill: token }, ctx);
  if (state === 'done') icon(m, 'done', 20, 'theme/onAccent', ctx);
  if (state === 'now') icon(m, 'sync', 20, 'theme/onAccent', ctx);
  if (state === 'failed') icon(m, 'close', 20, 'theme/onAccent', ctx);
  return m;
}

function steps(parent, list, ctx) {
  var card = al(parent, { name: 'Steps', dir: 'V', gap: 0, px: 12, py: 12, radius: 24, fill: 'theme/surface' }, ctx);
  card.layoutAlign = 'STRETCH';
  list.forEach(function (s) {
    var bar = s[2] !== null && s[2] !== undefined;
    var r = al(card, { name: s[1], dir: 'H', gap: 18, px: 16, py: 20, align: bar ? 'MIN' : 'CENTER' }, ctx);
    stretch(r);
    mark(r, s[0], ctx);
    var w = al(r, { name: 'Words', dir: 'V', gap: 10 }, ctx);
    w.layoutGrow = 1;
    var quiet = s[0] === 'next';
    txt(w, s[1], { size: 19, weight: quiet ? 'bold' : 'xbold', token: quiet ? 'theme/muted' : (s[0] === 'failed' ? 'theme/error' : 'theme/text') }, ctx);
    if (bar) {
      var track = box(w, { name: 'Track', w: RIGHT_W - 24 - 32 - 36 - 18, h: 8, radius: 4, fill: 'theme/raised' }, ctx);
      box(track, { name: 'Done', w: Math.round(track.width * s[2]), h: 8, radius: 4, fill: s[0] === 'failed' ? 'theme/error' : 'theme/accent' }, ctx);
    }
    if (s[3]) txt(w, s[3], { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
  });
  return card;
}

function listHead(parent, label, action, ctx) {
  var h = al(parent, { name: 'List head', dir: 'H', px: 4, align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(h);
  txt(h, label, { size: 15, weight: 'xbold', token: 'theme/muted' }, ctx);
  if (action) button(h, action, 'secondary', ctx, 'sync');
  return h;
}

// ---------- 1 welcome ----------

// offline: the newest version couldn't be found, so only a file already on the computer works.
function welcomeFrame(name, ctx, offline) {
  var w = win(name, 1, false, ctx);
  if (offline) {
    words(w.left, 'Couldn’t reach the internet', 'openCal looks for its newest version online, and this computer seems to be offline. Check the connection and try again, or use an openCal file you already have.', ctx);
    buttons(w.left, [['Try again', 'primary', 'sync']], ctx);
    option(w.right, { title: 'Newest openCal', note: 'Needs the internet to download.', state: 'error', icon: 'download', problem: 'No internet connection' }, ctx);
    option(w.right, { title: 'Use an openCal file I already have', note: 'Pick the opencal .img.xz file you downloaded before.', state: 'off', icon: 'notes' }, ctx);
  } else {
    words(w.left, 'Make an openCal SD card', 'This puts openCal on a microSD card for your Raspberry Pi. You need a card of 8 GB or more and about 15 minutes.', ctx);
    buttons(w.left, [['Next', 'primary']], ctx);
    option(w.right, { title: 'Newest openCal', note: 'Version ' + VERSION + ', downloaded while the card is written (1.1 GB).', state: 'on', icon: 'download' }, ctx);
    option(w.right, { title: 'Use an openCal file I already have', note: 'For a computer without internet. Pick an opencal .img.xz file.', state: 'off', icon: 'notes' }, ctx);
  }
  retheme(w.frame, ctx);
  return w.frame;
}

// ---------- 2 choose your SD card ----------

function cardFrame(name, ctx, tooSmall) {
  var w = win(name, 2, true, ctx);
  words(w.left, 'Choose your SD card', 'Put the card in this computer’s card reader. Only removable cards show here, never this computer’s own disks.', ctx);
  listHead(w.right, 'Cards found', 'Look again', ctx);
  if (tooSmall) {
    hint(w.left, 'sd card', 'Any microSD card of 8 GB or more works. 16 or 32 GB leaves room for updates.', 'theme/muted', ctx);
    buttons(w.left, [['Next', 'disabled']], ctx);
    option(w.right, { title: 'Kingston', note: '4 GB, in a USB card reader', state: 'disabled', icon: 'sd card', problem: 'Too small. openCal needs 8 GB or more.' }, ctx);
  } else {
    buttons(w.left, [['Next', 'primary']], ctx);
    option(w.right, { title: CARD[0], note: CARD[1], state: 'on', icon: 'sd card' }, ctx);
    option(w.right, { title: CARD_2[0], note: CARD_2[1], state: 'off', icon: 'sd card' }, ctx);
  }
  retheme(w.frame, ctx);
  return w.frame;
}

// ---------- 5 erase this card? ----------

function summaryRow(parent, iconName, label, value, ctx) {
  var r = al(parent, { name: label, dir: 'H', gap: 16, px: 16, h: 68, align: 'CENTER' }, ctx);
  stretch(r);
  r.counterAxisSizingMode = 'FIXED';
  anyIcon(r, iconName, 24, 'theme/muted', ctx);
  var l = txt(r, label, { size: 16, weight: 'bold', token: 'theme/muted' }, ctx);
  l.resize(130, l.height);
  l.textAutoResize = 'HEIGHT';
  txt(r, value, { size: 19, weight: 'xbold' }, ctx);
  return r;
}

function eraseFrame(name, ctx) {
  var w = win(name, 5, true, ctx);
  words(w.left, 'Erase this card?', 'Everything on ' + CARD[0] + ' (32 GB) will be deleted, then openCal is written to it. Your computer will ask for your password to allow this.', ctx);
  buttons(w.left, [['Erase and write', 'danger']], ctx);
  var card = al(w.right, { name: 'Summary', dir: 'V', gap: 0, px: 12, py: 12, radius: 24, fill: 'theme/surface' }, ctx);
  card.layoutAlign = 'STRETCH';
  summaryRow(card, 'sd card', 'SD card', CARD[0] + ', 32 GB', ctx);
  summaryRow(card, 'download', 'openCal', 'Version ' + VERSION, ctx);
  summaryRow(card, 'wifi', 'Wi-Fi', 'Park home', ctx);
  summaryRow(card, 'add person', 'Calendars', 'Alex (Proton), Jordan (Google)', ctx);
  retheme(w.frame, ctx);
  return w.frame;
}

// ---------- writing, done ----------

var WRITE_STEPS = ['Downloaded openCal ' + VERSION, 'Writing to the card', 'Checking the card', 'Adding your Wi-Fi and calendars'];

function writingFrame(name, ctx) {
  var w = win(name, 5, false, ctx);
  words(w.left, 'Writing openCal to your card', 'Leave the card in until this says it’s ready. It’s ejected for you at the end.', ctx);
  buttons(w.left, [['Cancel', 'secondary']], ctx);
  steps(w.right, [
    ['done', WRITE_STEPS[0]],
    ['now', WRITE_STEPS[1], 0.62, '62%, about 4 minutes left'],
    ['next', WRITE_STEPS[2]],
    ['next', WRITE_STEPS[3]]
  ], ctx);
  retheme(w.frame, ctx);
  return w.frame;
}

function doneFrame(name, ctx) {
  var w = win(name, 0, false, ctx);
  words(w.left, 'Your card is ready', 'It’s been checked and ejected, so you can take it out now.', ctx);
  hint(w.left, 'private', 'Keep the card safe until the wall has started once. Then your calendar sign-ins move into the wall’s encrypted storage and are wiped from the card.', 'theme/muted', ctx);
  buttons(w.left, [['Close', 'primary'], ['Make another card', 'secondary']], ctx);
  var list = al(w.right, { name: 'Next steps', dir: 'V', gap: 0, px: 12, py: 12, radius: 24, fill: 'theme/surface' }, ctx);
  list.layoutAlign = 'STRETCH';
  [
    'Put the card in the Raspberry Pi.',
    'Connect the touchscreen, then the power.',
    'Wait a few minutes. The first start restarts once, then the wall joins your Wi-Fi, asks for your location and shows your calendars.'
  ].forEach(function (s, i) {
    var r = al(list, { name: 'Step ' + (i + 1), dir: 'H', gap: 18, px: 16, py: 18, align: 'MIN' }, ctx);
    stretch(r);
    var n = al(r, { name: 'Number', dir: 'H', w: 36, h: 36, radius: 18, align: 'CENTER', justify: 'CENTER', fill: 'theme/raised' }, ctx);
    txt(n, String(i + 1), { size: 16, weight: 'xbold' }, ctx);
    para(r, s, RIGHT_W - 24 - 32 - 36 - 18, { size: 18, weight: 'bold', lineHeight: 26 }, ctx);
  });
  retheme(w.frame, ctx);
  return w.frame;
}

// ---------- errors while writing ----------

function removedFrame(name, ctx) {
  var w = win(name, 5, false, ctx);
  words(w.left, 'The card was removed', 'Writing stopped part way, so the card won’t start a Pi as it is. Put it back in and start again. Nothing on this computer was changed.', ctx);
  buttons(w.left, [['Start again', 'primary'], ['Choose a card', 'secondary']], ctx);
  steps(w.right, [
    ['done', WRITE_STEPS[0]],
    ['failed', 'Card removed while writing', 0.62, 'Stopped at 62%'],
    ['next', WRITE_STEPS[2]],
    ['next', WRITE_STEPS[3]]
  ], ctx);
  retheme(w.frame, ctx);
  return w.frame;
}

function checkFailedFrame(name, ctx) {
  var w = win(name, 5, false, ctx);
  words(w.left, 'The card didn’t pass the check', 'What was read back from the card doesn’t match what was written. The card may be worn out. Try again, or use a different card.', ctx);
  buttons(w.left, [['Try again', 'primary', 'sync'], ['Other card', 'secondary']], ctx);
  steps(w.right, [
    ['done', WRITE_STEPS[0]],
    ['done', 'Written to the card'],
    ['failed', 'The check found differences'],
    ['next', WRITE_STEPS[3]]
  ], ctx);
  retheme(w.frame, ctx);
  return w.frame;
}

// ---------- the wall's own screens ----------

function wallFrame(base, theme) {
  var src = figma.root.findAll(function (n) {
    return n.type === 'FRAME' && n.name === base + ', ' + theme && n.parent && (n.parent.type === 'PAGE' || n.parent.type === 'SECTION');
  })[0];
  if (!src) throw new Error('Missing "' + base + ', ' + theme + '". Run setup.js and signin.js first.');
  return src;
}

// A copy of a wall frame, with the on-screen keyboard hidden: the computer has its own.
function reuse(name, base, ctx) {
  removeNode(name);
  var c = wallFrame(base, ctx.dark ? 'dark' : 'light').clone();
  figma.currentPage.appendChild(c);
  c.name = name;
  c.findAll(function (n) { return n.name === 'Keyboard'; }).forEach(function (n) { n.visible = false; });
  return c;
}

// ---------- run ----------

await start();
await h.page(INSTALLER_PAGE);
removePrefix('Installer /');

// [what, build] where build is a function (drawn here) or the wall frame it reuses.
var list = [
  ['welcome', function (n, c) { return welcomeFrame(n, c); }],
  ['choose card', function (n, c) { return cardFrame(n, c); }],
  ['wifi list', 'Setup / 1 wifi list'],
  ['wifi password', 'Setup / 2 wifi password'],
  ['calendars', SI[1]],
  ['proton password', SI[3]],
  ['proton 2fa', SI[5]],
  ['proton human check', SI[6]],
  ['signing in', SI[8]],
  ['pick calendars', SI[9]],
  ['google', SI[10]],
  ['outlook', SI[11]],
  ['icloud', SI[12]],
  ['erase', eraseFrame],
  ['writing', writingFrame],
  ['done', doneFrame],
  ['card removed', removedFrame],
  ['card too small', function (n, c) { return cardFrame(n, c, true); }],
  ['no internet', function (n, c) { return welcomeFrame(n, c, true); }],
  ['check failed', checkFailedFrame],
  ['proton wrong password', SI[4]]
];
var frames = [];
var outs = [];
list.forEach(function (s, i) {
  var label = 'Installer / ' + (i + 1) + ' ' + s[0];
  var drawn = typeof s[1] === 'function';
  var l = drawn ? s[1](label + ', light', LIGHT_CTX) : reuse(label + ', light', s[1], LIGHT_CTX);
  var d = drawn ? s[1](label + ', dark', DARK_CTX) : reuse(label + ', dark', s[1], DARK_CTX);
  frames.push(l, d);
  // Only the new screens are exported; the reused ones are already in out/ under their wall names.
  if (drawn) {
    var file = 'installer-' + s[0].replace(/ /g, '-');
    outs.push([l, file + '-light.png'], [d, file + '-dark.png']);
  }
});
// Light on the left, dark on the right, one row per screen.
frames.forEach(function (f, i) {
  f.x = (i % 2) * (W + GAP);
  f.y = Math.floor(i / 2) * (H + GAP);
});
var saved = await exportAll(outs);
figma.viewport.scrollAndZoomIntoView(frames);
return { page: INSTALLER_PAGE, exported: saved };
