import { describe, expect, it } from 'vitest';
import { clockParts, longDate, msToNextMinute, shortTime } from './clock.js';

process.env.TZ = 'America/New_York';

describe('clock', () => {
  it('splits the time from AM and PM', () => {
    expect(clockParts(new Date(2026, 11, 1, 9, 41))).toEqual({ time: '9:41', ampm: 'AM' });
    expect(clockParts(new Date(2026, 11, 1, 0, 5))).toEqual({ time: '12:05', ampm: 'AM' });
    expect(clockParts(new Date(2026, 11, 1, 12, 0))).toEqual({ time: '12:00', ampm: 'PM' });
    expect(clockParts(new Date(2026, 11, 1, 21, 9))).toEqual({ time: '9:09', ampm: 'PM' });
  });

  it('writes the date like the design', () => {
    expect(longDate(new Date(2026, 11, 1, 9, 41))).toBe('Tuesday, December 1');
    expect(shortTime(new Date(2026, 11, 1, 9, 12))).toBe('9:12 AM');
  });

  it('waits until the next minute starts', () => {
    expect(msToNextMinute(new Date(2026, 11, 1, 9, 41, 0, 0))).toBe(60_000);
    expect(msToNextMinute(new Date(2026, 11, 1, 9, 41, 59, 500))).toBe(500);
  });
});
