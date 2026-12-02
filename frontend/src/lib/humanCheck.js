// Proton's human check (Figma "Sign in / 7 human check phone"). Proton's page refuses to load
// inside another site, so openCal never frames it. The wall shows a QR code of the check link
// to solve on a phone. Off the kiosk (a laptop through the SSH tunnel, or a dev machine),
// "Solve it here" also opens Proton's page in its own window. The kiosk can't come back from
// another window by touch, so it only offers the phone. The link holds the check token, so the
// code is drawn here on the device, never by an outside service, and the link is never shown.
import qrcode from 'qrcode-generator';

/** The kiosk starts openCal at `/?kiosk` (docs/deployment.md). */
export const isKiosk = (search) => new URLSearchParams(search).has('kiosk');

/** The ways this screen can solve the check: always the phone, and its own window off the kiosk. */
export const checkWays = ({ kiosk }) => (kiosk ? ['phone'] : ['phone', 'window']);

/**
 * A QR code for `text`: `{ size, dark, path }`. `dark[row][col]` is each module, and `path` is
 * one SVG path of the dark modules in a `size` by `size` box.
 */
export function qrCode(text) {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  const size = qr.getModuleCount();
  const dark = [];
  let path = '';
  for (let r = 0; r < size; r++) {
    const row = [];
    for (let c = 0; c < size; c++) {
      const on = qr.isDark(r, c);
      row.push(on);
      if (on) path += `M${c} ${r}h1v1h-1z`;
    }
    dark.push(row);
  }
  return { size, dark, path };
}

/** Opens Proton's page in its own window. No opener, so Proton's page can't reach openCal. */
export function openCheckWindow(url, open = window.open) {
  open(url, '_blank', 'noopener,noreferrer');
}
