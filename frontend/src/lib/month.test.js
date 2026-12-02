import { describe, expect, it } from 'vitest';
import { MONDAY, SUNDAY, dayKey, eventsByDay, monthRange, parseDay } from './dates.js';
import { MONTH_LINES, monthCells, monthTitle, weekdayNames } from './month.js';

process.env.TZ = 'America/New_York';

const allDay = (start, end, title) => ({ id: title, title, all_day: true, start, end });
const timed = (start, end, title) => ({ id: title, title, all_day: false, start, end });

function cellsFor(monthKey, events, now = parseDay('2026-12-01'), weekStart = SUNDAY) {
  const month = parseDay(monthKey);
  const { days } = monthRange(month, weekStart);
  return monthCells(days, eventsByDay(events, days), month, now);
}

describe('monthTitle', () => {
  it('names the month and year', () => {
    expect(monthTitle(parseDay('2026-12-15'))).toBe('December 2026');
  });
});

describe('weekdayNames', () => {
  it('starts on Sunday', () => {
    const { days } = monthRange(parseDay('2026-12-01'), SUNDAY);
    expect(weekdayNames(days)).toEqual(['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT']);
  });

  it('starts on Monday when the week does', () => {
    const { days } = monthRange(parseDay('2026-12-01'), MONDAY);
    expect(weekdayNames(days)).toEqual(['MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT', 'SUN']);
  });
});

describe('monthCells', () => {
  it('marks the days of the month, today, and the muted days around it', () => {
    const cells = cellsFor('2026-12-01', []);
    expect(cells).toHaveLength(42);
    expect(cells[0]).toMatchObject({ key: '2026-11-29', date: '29', inMonth: false });
    expect(cells[2]).toMatchObject({ key: '2026-12-01', inMonth: true, today: true });
    expect(cells.filter((c) => c.inMonth)).toHaveLength(31);
    expect(cells.filter((c) => c.today)).toHaveLength(1);
    expect(cells[41]).toMatchObject({ key: '2027-01-09', inMonth: false });
  });

  it('keeps two events and counts the rest as more', () => {
    const cells = cellsFor('2026-12-01', [
      allDay('2026-12-02', '2026-12-05', 'Grandma visiting'),
      timed('2026-12-02T14:00:00Z', '2026-12-02T15:00:00Z', 'Vet checkup'),
      timed('2026-12-02T16:00:00Z', '2026-12-02T17:00:00Z', 'Haircut'),
      timed('2026-12-02T20:00:00Z', '2026-12-02T21:00:00Z', 'Swim lesson')
    ]);
    const dec2 = cells.find((c) => c.key === '2026-12-02');
    expect(dec2.shown.map((e) => e.title)).toEqual(['Grandma visiting', 'Vet checkup']);
    expect(dec2.more).toBe(2);
    expect(MONTH_LINES).toBe(2);
    // A multi-day event shows on each of its days.
    expect(cells.find((c) => c.key === '2026-12-04').shown.map((e) => e.title)).toEqual(['Grandma visiting']);
    expect(cells.find((c) => c.key === '2026-12-05').shown).toEqual([]);
  });

  it('has no more chip on a day that fits', () => {
    const cells = cellsFor('2026-12-01', [timed('2026-12-11T23:00:00Z', '2026-12-12T01:00:00Z', 'Date night')]);
    expect(cells.find((c) => c.key === '2026-12-11').more).toBe(0);
  });

  it('fits a February that starts on the week start', () => {
    // Feb 1 2026 is a Sunday, so the 28 days fill four rows and March fills the last two.
    const cells = cellsFor('2026-02-01', [], parseDay('2026-02-10'));
    expect(cells[0]).toMatchObject({ key: '2026-02-01', inMonth: true });
    expect(cells[27]).toMatchObject({ key: '2026-02-28', inMonth: true });
    expect(cells.slice(28).every((c) => !c.inMonth)).toBe(true);
    expect(dayKey(cells[41].day)).toBe('2026-03-14');
  });

  it('fits a long month that needs all six rows', () => {
    // Aug 1 2026 is a Saturday, so Aug 31 falls in the sixth row.
    const cells = cellsFor('2026-08-01', []);
    expect(cells[6]).toMatchObject({ key: '2026-08-01', inMonth: true });
    expect(cells[36]).toMatchObject({ key: '2026-08-31', inMonth: true });
    expect(cells.filter((c) => c.inMonth)).toHaveLength(31);
  });

  it('does not take the same day in another year for the month', () => {
    const month = parseDay('2026-12-01');
    const days = [parseDay('2025-12-15')];
    expect(monthCells(days, new Map(), month, month)[0].inMonth).toBe(false);
  });
});
