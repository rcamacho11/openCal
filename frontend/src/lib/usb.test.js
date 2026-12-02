import { describe, expect, it } from 'vitest';
import { calendarName, foundWords, previewWords, savedWords, sizeWords, tooBigWords } from './usb.js';

process.env.TZ = 'America/New_York';

describe('usb words', () => {
  it('sizes files like the design', () => {
    expect(sizeWords(42 * 1024)).toBe('42 KB');
    expect(sizeWords(300)).toBe('300 bytes');
    expect(sizeWords(1100)).toBe('1 KB');
    expect(sizeWords(14 * 1024 * 1024)).toBe('14 MB');
    expect(tooBigWords({ size: 14 * 1024 * 1024 })).toBe('14 MB. Files can be up to 10 MB.');
  });

  it('says when a file was saved, in local time', () => {
    expect(savedWords('2026-11-28T15:00:00Z')).toBe('Saved Nov 28');
    expect(savedWords('2026-11-29T03:00:00Z')).toBe('Saved Nov 28');
  });

  it('counts the files found', () => {
    expect(foundWords(4)).toBe('Found 4 calendar files on the USB stick. Tap one to import it.');
    expect(foundWords(1)).toBe('Found 1 calendar file on the USB stick. Tap it to import it.');
    expect(foundWords(0)).toMatch(/no calendar files/);
  });

  it('says what a file holds, reading dates as calendar days', () => {
    expect(previewWords({ events: 46, first: '2026-09-02', last: '2027-06-12' })).toBe('46 events, from Sep 2 to Jun 12');
    expect(previewWords({ events: 1, first: '2026-09-02', last: '2026-09-02' })).toBe('1 event, on Sep 2');
    expect(previewWords({ events: 0, first: null, last: null })).toBe('No events in this file');
  });

  it('starts the name from the file name', () => {
    expect(calendarName('school-events.ics')).toBe('School events');
    expect(calendarName('leo_soccer.ICS')).toBe('Leo soccer');
    expect(calendarName('.ics')).toBe('Imported calendar');
  });
});
