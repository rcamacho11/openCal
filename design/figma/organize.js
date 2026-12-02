// Lays out both pages and rebuilds every prototype link, without redrawing a screen.
// Every screen script already does this when it ends; run this after editing the tables in lib.js.
//   node ../../../figma-agent-bridge-master/run.js lib.js organize.js --file openCal

return await organize();
