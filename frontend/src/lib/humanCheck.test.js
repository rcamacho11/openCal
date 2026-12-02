import { describe, expect, it } from 'vitest';
import { checkWays, isKiosk, qrCode } from './humanCheck.js';

// Proton's check page refuses to load inside another site (its CSP and frame rules), so
// openCal must never frame it. The check is solved on a phone through a QR code, or, off the
// kiosk, in Proton's own window.
describe('human check', () => {
  it('never offers a framed page', () => {
    expect(checkWays({ kiosk: false })).toEqual(['phone', 'window']);
    expect(checkWays({ kiosk: true })).toEqual(['phone']);
    expect(checkWays({ kiosk: false })).not.toContain('frame');
  });

  it('knows the kiosk from its start address', () => {
    expect(isKiosk('?kiosk')).toBe(true);
    expect(isKiosk('?kiosk=1&x=2')).toBe(true);
    expect(isKiosk('')).toBe(false);
    expect(isKiosk('?view=week')).toBe(false);
  });

  it('draws a QR code with its three corner squares', () => {
    const url = 'https://verify.proton.me/?methods=captcha&token=abcDEF123456789abcDEF123456789abcDEF123456789';
    const qr = qrCode(url);
    expect(qr.size).toBeGreaterThanOrEqual(25);
    const dark = (r, c) => qr.dark[r][c];
    // Each finder square has a dark outer ring and a light ring inside it.
    for (const [r, c] of [[0, 0], [0, qr.size - 7], [qr.size - 7, 0]]) {
      expect(dark(r, c)).toBe(true);
      expect(dark(r + 6, c + 6)).toBe(true);
      expect(dark(r + 1, c + 1)).toBe(false);
      expect(dark(r + 3, c + 3)).toBe(true);
    }
    expect(qr.path).toMatch(/^M\d+ \d+h1v1h-1z/);
  });

  it('gives the same code for the same link and another for another', () => {
    expect(qrCode('https://verify.proton.me/?token=a').path).toBe(qrCode('https://verify.proton.me/?token=a').path);
    expect(qrCode('https://verify.proton.me/?token=a').path).not.toBe(qrCode('https://verify.proton.me/?token=b').path);
  });
});
