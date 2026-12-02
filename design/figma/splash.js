// openCal start up: what the wall shows from power on to the first calendar.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js splash.js --out out --file openCal
//
// 1. Splash: the screen while the Pi boots and the server starts. No clock yet, since the
//    time may not be set until the network is up.
// 2. First run: no calendars yet. Three ways in, as a list rather than three cards in a row.
// 3. First run offline: Wi-Fi was skipped and the clock set (setup.js). Two ways in that work
//    without internet: a file from a USB stick, or an empty calendar to add events to.

function appIcon(parent, size) {
  var a = COMP['Logo / App icon'].createInstance();
  a.rescale(size / a.width);
  parent.appendChild(a);
  return a;
}

function splashFrame(name, ctx) {
  var f = screen(name, ctx, 0);
  f.primaryAxisAlignItems = 'CENTER';
  f.counterAxisAlignItems = 'CENTER';

  var middle = al(f, { name: 'Middle', dir: 'V', gap: 28, align: 'CENTER' }, ctx);
  appIcon(middle, 136);
  var words = al(middle, { name: 'Name', dir: 'V', gap: 6, align: 'CENTER' }, ctx);
  txt(words, 'openCal', { size: 52, weight: 'xbold' }, ctx);
  txt(words, 'Everyone’s calendar, on the wall', { size: 18, weight: 'bold', token: 'theme/muted' }, ctx);

  // Progress: a short track, filled as the start up steps finish. It moves only when a step
  // finishes, so nothing loops.
  var prog = al(middle, { name: 'Progress', dir: 'V', gap: 12, align: 'CENTER' }, ctx);
  space(prog, 1, 20);
  var track = box(prog, { name: 'Track', w: 240, h: 6, radius: 3, fill: 'theme/raised' }, ctx);
  box(track, { name: 'Done', w: 150, h: 6, radius: 3, fill: 'theme/accent' }, ctx);
  txt(prog, 'Loading your calendars', { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);

  var foot = txt(f, 'Version 1.0', { size: 13, weight: 'bold', token: 'theme/muted' }, ctx);
  foot.layoutPositioning = 'ABSOLUTE';
  foot.x = (W - foot.width) / 2;
  foot.y = H - PY - foot.height - 8;
  retheme(f, ctx);
  return f;
}

// One way to add a calendar: icon, title, a line on what it gives you, and an arrow.
function choice(parent, iconName, title, note, first, ctx) {
  var r = al(parent, { name: title, dir: 'H', gap: 18, px: 20, py: 18, radius: 20, fill: 'theme/surface', align: 'CENTER' }, ctx);
  stretch(r);
  var ic = al(r, { name: 'Icon', dir: 'H', w: 56, h: 56, radius: 28, fill: first ? 'theme/accent' : 'theme/raised', align: 'CENTER', justify: 'CENTER' }, ctx);
  icon(ic, iconName, 26, first ? 'theme/onAccent' : null, ctx);
  var words = al(r, { name: 'Words', dir: 'V', gap: 4 }, ctx);
  words.layoutSizingHorizontal = 'FILL';
  txt(words, title, { size: 20, weight: 'xbold' }, ctx);
  clip(txt(words, note, { size: 15, weight: 'bold', token: 'theme/muted' }, ctx), 2);
  icon(r, 'forward', 24, 'theme/muted', ctx);
  return r;
}

// offline: Wi-Fi was skipped. Two choices that work without internet, and a way back to Wi-Fi.
function firstRunFrame(name, ctx, offline) {
  var f = screen(name, ctx, 0);

  // Top: the name on the left, the time on the right. No sync status, since nothing syncs yet.
  var top = al(f, { name: 'Top', dir: 'H', align: 'CENTER', justify: 'SPACE_BETWEEN' }, ctx);
  stretch(top);
  var brand = al(top, { name: 'Brand', dir: 'H', gap: 12, align: 'CENTER' }, ctx);
  appIcon(brand, 40);
  txt(brand, 'openCal', { size: 24, weight: 'xbold' }, ctx);
  var time = al(top, { name: 'Time', dir: 'H', gap: 14, align: 'CENTER' }, ctx);
  txt(time, NOW.date, { size: 18, weight: 'bold', token: 'theme/muted' }, ctx);
  txt(time, NOW.clock + ' ' + NOW.ampm, { size: 24, weight: 'xbold' }, ctx);

  var body = al(f, { name: 'Body', dir: 'H', gap: 72, align: 'CENTER' }, ctx);
  grow(body);
  body.layoutGrow = 1;
  body.paddingLeft = 40;
  body.paddingRight = 12;

  var left = al(body, { name: 'Welcome', dir: 'V', gap: 18 }, ctx);
  txt(left, 'Let’s add your first calendar', { size: 40, weight: 'xbold' }, ctx).name = 'Title';
  para(left, 'openCal puts everyone’s events on this screen, one color per person. Start with one calendar. You can add people and more calendars in Settings at any time.', 420, { size: 18, token: 'theme/muted', lineHeight: 28 }, ctx);
  var note = al(left, { name: 'Privacy', dir: 'H', gap: 10, align: 'CENTER' }, ctx);
  space(left, 1, 4);
  left.appendChild(note);
  icon(note, 'private', 20, 'theme/muted', ctx);
  txt(note, 'openCal keeps your events on this device only.', { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);

  var list = al(body, { name: 'Choices', dir: 'V', gap: 12, w: W - PX * 2 - 52 - 72 - left.width }, ctx);
  if (offline) {
    // Wi-Fi was skipped: only the ways that work without internet. Sign in and share links
    // come back once Wi-Fi is connected, from Settings > People and calendars > Add calendar.
    choice(list, 'list', 'Import a calendar file', 'Copy events from a file on a USB stick.', true, ctx);
    choice(list, 'add', 'Add events yourself', 'Start with an empty calendar and add events on this screen.', false, ctx);
  } else {
    choice(list, 'private', 'Sign in to your calendar', 'Proton, Google, Outlook or iCloud. See and edit your events.', true, ctx);
    choice(list, 'share link', 'Paste a share link', 'Show a calendar from Proton, Google or another app. Read only.', false, ctx);
    choice(list, 'list', 'Import a calendar file', 'Copy events from a file exported from another app.', false, ctx);
  }
  if (offline) {
    var back = al(list, { name: 'Wi-Fi', dir: 'H', gap: 14, px: 8, align: 'CENTER' }, ctx);
    icon(back, 'wifi', 22, 'theme/muted', ctx);
    var bw = txt(back, 'No Wi-Fi yet. Connect to sign in or add share links.', { size: 15, weight: 'bold', token: 'theme/muted' }, ctx);
    bw.layoutGrow = 1;
    button(back, 'Connect to Wi-Fi', 'secondary', ctx);
    stretch(back);
  }

  retheme(f, ctx);
  return f;
}

// ---------- run ----------

await start();

var frames = [
  splashFrame('Start / 1 splash, light', LIGHT_CTX),
  splashFrame('Start / 1 splash, dark', DARK_CTX),
  firstRunFrame('Start / 2 first run, light', LIGHT_CTX),
  firstRunFrame('Start / 2 first run, dark', DARK_CTX),
  firstRunFrame('Start / 3 first run offline, light', LIGHT_CTX, true),
  firstRunFrame('Start / 3 first run offline, dark', DARK_CTX, true)
];
var saved = await exportAll([
  [frames[0], 'splash-light.png'], [frames[1], 'splash-dark.png'],
  [frames[2], 'first-run-light.png'], [frames[3], 'first-run-dark.png'],
  [frames[4], 'first-run-offline-light.png'], [frames[5], 'first-run-offline-dark.png']
]);
var layout = await organize();
figma.viewport.scrollAndZoomIntoView(frames);
return { page: PAGE, exported: saved, layout: layout };
