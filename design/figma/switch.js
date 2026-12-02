// openCal view switch motion, a board in light and dark.
// Run from this folder, after lib.js:
//   node ../../../figma-agent-bridge-master/run.js lib.js switch.js --out out --file openCal
//
// Tapping Day, Week or Month slides the thumb (the raised piece behind the chosen word) over to
// it like a drop of water: its front edge runs ahead to the new word, the back edge catches up,
// and it settles there. At the same time the calendar slides out toward the side of the new view
// and the new one slides in after it: later views (Week after Day, Month after Week) come in
// from the right, earlier ones from the left. The title over the calendar ("December 2026")
// slides with it instead of fading. The header, people bar and range buttons stay put.
// The prototype plays the slide between the main views (MOTION.later and MOTION.earlier in
// lib.js). This board shows the thumb's three steps, which a prototype can't.

var STAGES = [
  ['1 Tap Month', 'The thumb is on Week.', 'on'],
  ['2 Stretch', 'Its front edge runs to Month first, 120 ms.', 'stretch'],
  ['3 Settle', 'The back edge catches up, 180 ms.', 'off']
];

function motionBoard(name, title, ctx) {
  removeNode(name);
  var b = al(null, { name: name, dir: 'V', gap: 24, px: 48, py: 40, w: W, fill: 'theme/background' }, ctx);
  b.primaryAxisSizingMode = 'AUTO';
  figma.currentPage.appendChild(b);
  setMode(b, ctx);
  txt(b, title, { size: 30, weight: 'xbold' }, ctx);
  para(b, 'Picking a view slides the thumb to it like a drop: the front edge leads and the back edge follows, 300 ms in all. The calendar slides the same way at the same time. Later views come in from the right, earlier ones from the left. With reduced motion the thumb jumps and the views fade.', W - 96, { size: 15, token: 'theme/muted' }, ctx);

  var row = al(b, { name: 'Steps', dir: 'H', gap: 48, align: 'MIN' }, ctx);
  STAGES.forEach(function (s) {
    var cell = al(row, { name: s[0], dir: 'V', gap: 12 }, ctx);
    txt(cell, s[0], { size: 13, weight: 'xbold', token: 'theme/muted' }, ctx);
    // Measure the segments on a plain switch, then draw the thumb for this step.
    var probe = viewSwitch(cell, 'Week', ctx);
    var week = probe.findOne(function (n) { return n.name === 'Week'; });
    var month = probe.findOne(function (n) { return n.name === 'Month'; });
    var thumb = s[2] === 'on' ? [week.x, week.width]
      : s[2] === 'stretch' ? [week.x, month.x + month.width - week.x]
      : [month.x, month.width];
    probe.remove();
    var v = viewSwitch(cell, s[2] === 'off' ? 'Month' : 'Week', ctx, thumb);
    v.rescale(1.5);
    txt(cell, s[1], { size: 15 }, ctx);
  });

  var slide = al(b, { name: 'Calendar', dir: 'H', gap: 16, align: 'CENTER' }, ctx);
  txt(slide, 'Week to Month', { size: 15, weight: 'xbold' }, ctx);
  icon(slide, 'back', 22, 'theme/accent', ctx);
  txt(slide, 'the week and its title slide out to the left, and the month and "December 2026" follow in from the right.', { size: 15 }, ctx);
  retheme(b, ctx);
  return b;
}

// ---------- run ----------

await start();

var light = motionBoard('Main view / 6 view switch motion, light', 'View switch motion, light', LIGHT_CTX);
var dark = motionBoard('Main view / 6 view switch motion, dark', 'View switch motion, dark', DARK_CTX);
var saved = await exportAll([[light, 'switch-motion-light.png'], [dark, 'switch-motion-dark.png']]);
var layout = await organize();
figma.viewport.scrollAndZoomIntoView([light, dark]);
return { page: PAGE, exported: saved, layout: layout };
