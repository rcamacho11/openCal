import { describe, expect, it } from 'vitest';
import { dayHeader, eventColors, fitCount, isPast, rangeTitle, timeLabel } from './week.js';
import { weekRange } from './dates.js';

// A timed event between two local times, sent in UTC like the API does.
const timed = (start, end) => ({ all_day: false, start: start.toISOString(), end: end.toISOString() });
const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);

describe('rangeTitle', () => {
  it('names both months when the week crosses one', () => {
    expect(rangeTitle(weekRange(local(2026, 12, 1)).days)).toBe('Nov 29 to Dec 5, 2026');
  });

  it('names the month once inside one month', () => {
    expect(rangeTitle(weekRange(local(2026, 12, 8)).days)).toBe('Dec 6 to 12, 2026');
  });

  it('names both years when the week crosses one', () => {
    expect(rangeTitle(weekRange(local(2026, 12, 29)).days)).toBe('Dec 27, 2026 to Jan 2, 2027');
  });
});

describe('dayHeader', () => {
  it('gives the short weekday in capitals and the date', () => {
    expect(dayHeader(local(2026, 12, 1))).toEqual({ weekday: 'TUE', date: '1' });
  });
});

describe('eventColors', () => {
  it('maps a person key to its tokens', () => {
    expect(eventColors({ color: 'rose' })).toEqual({ dot: 'var(--person-rose)', tint: 'var(--person-rose-tint)' });
  });

  it('mixes a tint from a calendar override', () => {
    const colors = eventColors({ color: '#12AB34' });
    expect(colors.dot).toBe('#12AB34');
    expect(colors.tint).toContain('#12AB34');
  });

  it('falls back to slate for no person or anything unknown, so nothing odd reaches a style', () => {
    for (const color of [null, undefined, 'pink', 'red; background: url(x)', '#12345']) {
      expect(eventColors({ color }).dot).toBe('var(--person-slate)');
    }
  });
});

describe('timeLabel', () => {
  const day = local(2026, 12, 1);

  it('shows the start time on the day it starts', () => {
    expect(timeLabel(timed(local(2026, 12, 1, 15, 30), local(2026, 12, 1, 16)), day)).toBe('3:30 PM');
  });

  it('shows when it ends on the day after it crossed midnight', () => {
    const late = timed(local(2026, 11, 30, 23), local(2026, 12, 1, 1));
    expect(timeLabel(late, day)).toBe('Until 1:00 AM');
  });

  it('says all day for a middle day of a long timed event', () => {
    const trip = timed(local(2026, 11, 30, 9), local(2026, 12, 2, 17));
    expect(timeLabel(trip, day)).toBe('All day');
  });
});

describe('isPast', () => {
  const day = local(2026, 12, 1);
  const now = local(2026, 12, 1, 9, 41);
  const gym = timed(local(2026, 12, 1, 7, 30), local(2026, 12, 1, 8, 30));

  it('is true for an event on today that has ended', () => {
    expect(isPast(gym, day, now)).toBe(true);
  });

  it('is false for one still going', () => {
    expect(isPast(timed(local(2026, 12, 1, 9), local(2026, 12, 1, 10)), day, now)).toBe(false);
  });

  it('is false on other days, so earlier days in the week keep full color', () => {
    expect(isPast(timed(local(2026, 11, 30, 8), local(2026, 11, 30, 9)), local(2026, 11, 30), now)).toBe(false);
  });

  it('is false for all-day events', () => {
    expect(isPast({ all_day: true, start: '2026-12-01', end: '2026-12-02' }, day, now)).toBe(false);
  });
});

describe('fitCount', () => {
  it('shows everything when it all fits, with no chip', () => {
    expect(fitCount([60, 120, 180], 200, 32)).toBe(3);
  });

  it('keeps room for the chip when some do not fit', () => {
    expect(fitCount([60, 120, 180, 240], 200, 32)).toBe(2);
  });

  it('handles an empty day and a day where nothing fits', () => {
    expect(fitCount([], 200, 32)).toBe(0);
    expect(fitCount([300, 400], 200, 32)).toBe(0);
  });
});
