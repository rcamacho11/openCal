import { describe, expect, it } from 'vitest';
import { calendarOf, notesText, personOf, whenLines } from './details.js';

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
// A timed event sent in UTC like the API.
const timed = (from, to) => ({ all_day: false, start: from.toISOString(), end: to.toISOString() });
const allDay = (start, end) => ({ all_day: true, start, end });

describe('whenLines', () => {
  it('gives the day and the hours, with one AM or PM when both are the same', () => {
    expect(whenLines(timed(local(2026, 12, 1, 15, 30), local(2026, 12, 1, 17)))).toEqual([
      'Tuesday, December 1',
      '3:30 to 5:00 PM'
    ]);
  });

  it('gives both halves of the day when they differ', () => {
    expect(whenLines(timed(local(2026, 12, 1, 11, 30), local(2026, 12, 1, 13)))[1]).toBe(
      '11:30 AM to 1:00 PM'
    );
  });

  it('names both days for an event across midnight', () => {
    expect(whenLines(timed(local(2026, 12, 1, 23), local(2026, 12, 2, 1)))).toEqual([
      'Tuesday, December 1 to Wednesday, December 2',
      '11:00 PM to 1:00 AM'
    ]);
  });

  it('keeps an event that ends at midnight on its own day', () => {
    expect(whenLines(timed(local(2026, 12, 1, 22), local(2026, 12, 2)))).toEqual([
      'Tuesday, December 1',
      '10:00 PM to 12:00 AM'
    ]);
  });

  it('says All day for a one day all-day event', () => {
    expect(whenLines(allDay('2026-12-01', '2026-12-02'))).toEqual(['Tuesday, December 1', 'All day']);
  });

  it('gives the last day of a longer all-day event, not the exclusive end', () => {
    expect(whenLines(allDay('2026-12-02', '2026-12-05'))).toEqual([
      'Wednesday, December 2 to Friday, December 4',
      'All day'
    ]);
  });
});

describe('personOf', () => {
  const people = [
    { id: 1, name: 'Alex' },
    { id: 3, name: 'Leo' }
  ];

  it('finds the person', () => {
    expect(personOf({ person_id: 3 }, people).name).toBe('Leo');
  });

  it('is null with no person or one the list does not know', () => {
    expect(personOf({ person_id: null }, people)).toBeNull();
    expect(personOf({ person_id: 9 }, people)).toBeNull();
  });
});

describe('calendarOf', () => {
  const sources = [{ id: 7, name: 'Swim club', source_label: 'Share link' }];

  it('finds the calendar', () => {
    expect(calendarOf({ source_id: 7 }, sources).name).toBe('Swim club');
  });

  it('is null when the calendar is not in the list', () => {
    expect(calendarOf({ source_id: 8 }, sources)).toBeNull();
  });
});

describe('notesText', () => {
  it('trims the notes and keeps the line breaks inside them', () => {
    expect(notesText('  Lane 3\nwith coach Dana.\n')).toBe('Lane 3\nwith coach Dana.');
  });

  it('leaves markup as it is, for the sheet to show as text', () => {
    expect(notesText('<b>Bring</b> <img src=x onerror=alert(1)>')).toBe('<b>Bring</b> <img src=x onerror=alert(1)>');
  });

  it('is null for empty or missing notes', () => {
    expect(notesText('   ')).toBeNull();
    expect(notesText(null)).toBeNull();
    expect(notesText(undefined)).toBeNull();
  });
});
