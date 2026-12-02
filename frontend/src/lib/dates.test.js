import { describe, expect, it } from 'vitest';
import {
  MONDAY,
  SUNDAY,
  addDays,
  addMonths,
  dayKey,
  dayRange,
  eventDayKeys,
  eventsByDay,
  monthRange,
  parseDay,
  startOfWeek,
  weekRange
} from './dates.js';

// A zone with daylight saving, so the tests don't depend on the machine.
// In 2026 New York falls back on Nov 1 and springs forward on Mar 8.
// Set before any test builds a date, including in describe blocks.
process.env.TZ = 'America/New_York';

const keys = (days) => days.map(dayKey);
const timed = (start, end, title = 'Timed') => ({ title, all_day: false, start, end });
const allDay = (start, end, title = 'All day') => ({ title, all_day: true, start, end });

describe('day keys', () => {
  it('round trips a date', () => {
    expect(dayKey(parseDay('2026-12-01'))).toBe('2026-12-01');
  });

  it('rejects anything else', () => {
    expect(() => parseDay('2026-12-01T00:00:00Z')).toThrow();
  });

  it('adds days across daylight saving without drifting', () => {
    const day = parseDay('2026-10-31');
    expect(addDays(day, 1).getHours()).toBe(0);
    expect(dayKey(addDays(day, 1))).toBe('2026-11-01');
    expect(dayKey(addDays(day, 2))).toBe('2026-11-02');
  });
});

describe('week start (FR-27)', () => {
  // Wednesday, Dec 2 2026
  const wed = parseDay('2026-12-02');

  it('starts on Sunday', () => {
    expect(dayKey(startOfWeek(wed, SUNDAY))).toBe('2026-11-29');
  });

  it('starts on Monday', () => {
    expect(dayKey(startOfWeek(wed, MONDAY))).toBe('2026-11-30');
  });

  it('keeps a Sunday in its own week when weeks start on Sunday', () => {
    expect(dayKey(startOfWeek(parseDay('2026-11-29'), SUNDAY))).toBe('2026-11-29');
  });

  it('puts a Sunday at the end of the week when weeks start on Monday', () => {
    expect(dayKey(startOfWeek(parseDay('2026-11-29'), MONDAY))).toBe('2026-11-23');
  });
});

describe('ranges', () => {
  it('day range is one day with an exclusive end', () => {
    const r = dayRange(new Date(2026, 11, 2, 15, 30));
    expect(keys(r.days)).toEqual(['2026-12-02']);
    expect(dayKey(r.start)).toBe('2026-12-02');
    expect(dayKey(r.end)).toBe('2026-12-03');
  });

  it('week range is 7 days from the week start', () => {
    const r = weekRange(parseDay('2026-12-02'), MONDAY);
    expect(keys(r.days)).toEqual([
      '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03',
      '2026-12-04', '2026-12-05', '2026-12-06'
    ]);
    expect(dayKey(r.end)).toBe('2026-12-07');
  });

  it('week range across daylight saving keeps every day at midnight', () => {
    const r = weekRange(parseDay('2026-11-01'), SUNDAY);
    expect(r.days.every((d) => d.getHours() === 0)).toBe(true);
    expect(keys(r.days)[6]).toBe('2026-11-07');
  });

  it('month range is a 6 week grid starting the week of the 1st', () => {
    const r = monthRange(parseDay('2026-12-15'), SUNDAY);
    expect(r.days).toHaveLength(42);
    expect(dayKey(r.start)).toBe('2026-11-29');
    expect(dayKey(r.days[41])).toBe('2027-01-09');
    expect(dayKey(r.end)).toBe('2027-01-10');
  });

  it('month grid follows Monday starts', () => {
    const r = monthRange(parseDay('2026-12-15'), MONDAY);
    expect(dayKey(r.start)).toBe('2026-11-30');
  });

  it('moving a month lands on the 1st, even from the 31st', () => {
    expect(dayKey(addMonths(parseDay('2027-01-31'), 1))).toBe('2027-02-01');
    expect(dayKey(addMonths(parseDay('2026-12-15'), 1))).toBe('2027-01-01');
    expect(dayKey(addMonths(parseDay('2026-01-10'), -1))).toBe('2025-12-01');
  });

  it('month that starts on the week start begins on the 1st', () => {
    // Feb 1 2026 is a Sunday
    expect(dayKey(monthRange(parseDay('2026-02-20'), SUNDAY).start)).toBe('2026-02-01');
  });
});

describe('which days an event shows on', () => {
  it('one all-day event ends exclusive', () => {
    expect(eventDayKeys(allDay('2026-12-02', '2026-12-03'))).toEqual(['2026-12-02']);
  });

  it('multi-day all-day event covers each day up to the end', () => {
    expect(eventDayKeys(allDay('2026-12-30', '2027-01-02')))
      .toEqual(['2026-12-30', '2026-12-31', '2027-01-01']);
  });

  it('all-day dates are not shifted by the time zone', () => {
    // As UTC midnight this would be the evening before in New York.
    expect(eventDayKeys(allDay('2026-12-02', '2026-12-03'))).toEqual(['2026-12-02']);
  });

  it('timed event shows on its local day, not its UTC day', () => {
    // 02:00 UTC on Dec 2 is 21:00 on Dec 1 in New York.
    expect(eventDayKeys(timed('2026-12-02T02:00:00Z', '2026-12-02T03:00:00Z')))
      .toEqual(['2026-12-01']);
  });

  it('timed event across midnight shows on both days', () => {
    // 22:00 Dec 1 to 01:00 Dec 2 in New York
    expect(eventDayKeys(timed('2026-12-02T03:00:00Z', '2026-12-02T06:00:00Z')))
      .toEqual(['2026-12-01', '2026-12-02']);
  });

  it('timed event ending exactly at midnight stays on one day', () => {
    // 22:00 to 00:00 in New York
    expect(eventDayKeys(timed('2026-12-02T03:00:00Z', '2026-12-02T05:00:00Z')))
      .toEqual(['2026-12-01']);
  });

  it('timed event with no length shows on its start day', () => {
    expect(eventDayKeys(timed('2026-12-02T15:00:00Z', '2026-12-02T15:00:00Z')))
      .toEqual(['2026-12-02']);
  });

  it('timed event over several days covers each one', () => {
    expect(eventDayKeys(timed('2026-12-01T15:00:00Z', '2026-12-03T15:00:00Z')))
      .toEqual(['2026-12-01', '2026-12-02', '2026-12-03']);
  });
});

describe('events by day', () => {
  const week = weekRange(parseDay('2026-12-02'), SUNDAY).days;

  it('gives every day an entry, empty or not', () => {
    const map = eventsByDay([], week);
    expect([...map.keys()]).toEqual(keys(week));
    expect([...map.values()].every((list) => list.length === 0)).toBe(true);
  });

  it('places an event across midnight on both days', () => {
    const late = timed('2026-12-02T03:00:00Z', '2026-12-02T06:00:00Z', 'Late');
    const map = eventsByDay([late], week);
    expect(map.get('2026-12-01')).toEqual([late]);
    expect(map.get('2026-12-02')).toEqual([late]);
    expect(map.get('2026-12-03')).toEqual([]);
  });

  it('drops the parts of an event outside the range', () => {
    const trip = allDay('2026-11-27', '2026-12-01', 'Trip');
    const map = eventsByDay([trip], week);
    expect(map.has('2026-11-28')).toBe(false);
    expect(map.get('2026-11-29')).toEqual([trip]);
    expect(map.get('2026-11-30')).toEqual([trip]);
    expect(map.get('2026-12-01')).toEqual([]);
  });

  it('sorts all-day first, then by start, then by title', () => {
    const lunch = timed('2026-12-02T17:00:00Z', '2026-12-02T18:00:00Z', 'Lunch');
    const standup = timed('2026-12-02T14:00:00Z', '2026-12-02T14:15:00Z', 'Standup');
    const call = timed('2026-12-02T14:00:00Z', '2026-12-02T14:30:00Z', 'Call');
    const bday = allDay('2026-12-02', '2026-12-03', 'Birthday');
    const map = eventsByDay([lunch, standup, call, bday], week);
    expect(map.get('2026-12-02').map((e) => e.title))
      .toEqual(['Birthday', 'Call', 'Standup', 'Lunch']);
  });
});
