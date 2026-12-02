import { describe, expect, it } from 'vitest';
import {
  columnOf,
  dayColumns,
  dayTitle,
  FIRST_HOUR,
  firstHour,
  hourLabel,
  hoursOn,
  isAllDayOn,
  laterLabel,
  placeTimed,
  rangeLabel,
  UNASSIGNED
} from './day.js';

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
// A timed event on Dec 1, 2026 between two hours (decimals allowed), sent in UTC like the API.
const at = (h) => local(2026, 12, 1, Math.floor(h), Math.round((h % 1) * 60));
const timed = (title, from, to, extra = {}) => ({
  title,
  all_day: false,
  start: at(from).toISOString(),
  end: at(to).toISOString(),
  ...extra
});
const day = local(2026, 12, 1);

const people = [
  { id: 1, name: 'Alex', color: 'blue', avatar: 'A', visible: true },
  { id: 2, name: 'Maya', color: 'rose', avatar: null, visible: false },
  { id: 3, name: 'Leo', color: 'green', avatar: 'L', visible: true }
];

describe('dayTitle', () => {
  it('gives the weekday, month and date', () => {
    expect(dayTitle(day)).toBe('Tuesday, December 1');
  });
});

describe('hourLabel', () => {
  it('names hours on a 12 hour clock', () => {
    expect([0, 7, 12, 13, 20, 24].map(hourLabel)).toEqual(['12 AM', '7 AM', '12 PM', '1 PM', '8 PM', '12 AM']);
  });
});

describe('hoursOn', () => {
  it('gives start and end in hours from midnight', () => {
    expect(hoursOn(timed('Gym', 7.5, 8.5), day)).toEqual({ start: 7.5, end: 8.5 });
  });

  it('starts at midnight for an event from the day before', () => {
    const late = { all_day: false, start: local(2026, 11, 30, 23).toISOString(), end: at(1).toISOString() };
    expect(hoursOn(late, day)).toEqual({ start: 0, end: 1 });
  });

  it('runs to 24 for an event that goes past midnight', () => {
    const late = { all_day: false, start: at(22).toISOString(), end: local(2026, 12, 2, 1).toISOString() };
    expect(hoursOn(late, day)).toEqual({ start: 22, end: 24 });
  });
});

describe('isAllDayOn', () => {
  it('is true for all-day events and for a middle day of a long timed one', () => {
    expect(isAllDayOn({ all_day: true, start: '2026-12-01', end: '2026-12-02' }, day)).toBe(true);
    const trip = { all_day: false, start: local(2026, 11, 30, 9).toISOString(), end: local(2026, 12, 2, 17).toISOString() };
    expect(isAllDayOn(trip, day)).toBe(true);
  });

  it('is false for a timed event inside the day', () => {
    expect(isAllDayOn(timed('Gym', 7.5, 8.5), day)).toBe(false);
  });
});

describe('dayColumns', () => {
  it('gives one column per shown person, in order', () => {
    const columns = dayColumns(people, [{ person_id: 1 }]);
    expect(columns.map((c) => c.name)).toEqual(['Alex', 'Leo']);
    expect(columns[0]).toEqual({ key: 1, name: 'Alex', letter: 'A', color: 'var(--person-blue)' });
  });

  it('adds Unassigned only when an event has no person, or one the list does not know', () => {
    expect(dayColumns(people, [{ person_id: null }]).at(-1).key).toBe(UNASSIGNED);
    expect(dayColumns(people, [{ person_id: 99 }]).at(-1).key).toBe(UNASSIGNED);
    expect(dayColumns(people, [{ person_id: 3 }]).map((c) => c.key)).toEqual([1, 3]);
  });
});

describe('columnOf', () => {
  it('uses the person, or Unassigned for none or an unknown one', () => {
    expect(columnOf({ person_id: 3 }, people)).toBe(3);
    expect(columnOf({ person_id: null }, people)).toBe(UNASSIGNED);
    expect(columnOf({ person_id: 99 }, people)).toBe(UNASSIGNED);
  });
});

describe('placeTimed', () => {
  it('puts events that do not overlap in one lane', () => {
    const { placed } = placeTimed([timed('Lunch', 12.5, 13.5), timed('Gym', 7.5, 8.5)], day);
    expect(placed.map((p) => [p.event.title, p.lane, p.lanes])).toEqual([
      ['Gym', 0, 1],
      ['Lunch', 0, 1]
    ]);
  });

  it('puts overlapping events side by side', () => {
    const { placed } = placeTimed([timed('Vet checkup', 8, 9), timed('Call the bank', 8.5, 9.5), timed('Haircut', 11.5, 12.5)], day);
    expect(placed.map((p) => [p.event.title, p.lane, p.lanes])).toEqual([
      ['Vet checkup', 0, 2],
      ['Call the bank', 1, 2],
      ['Haircut', 0, 1]
    ]);
  });

  it('reuses a lane once it is free, and counts lanes for the whole group', () => {
    const { placed } = placeTimed([timed('A', 8, 12), timed('B', 8, 9), timed('C', 9, 10)], day);
    expect(placed.map((p) => [p.event.title, p.lane, p.lanes])).toEqual([
      ['A', 0, 2],
      ['B', 1, 2],
      ['C', 1, 2]
    ]);
  });

  it('gives a short event the shortest drawn length, half an hour unless asked', () => {
    expect(placeTimed([timed('Reminder', 9, 9)], day).placed[0]).toMatchObject({ start: 9, end: 9.5 });
    expect(placeTimed([timed('Drop-off', 8, 8.25)], day, 1).placed[0]).toMatchObject({ start: 8, end: 9 });
  });

  it('sets a short event beside the next one when its drawn length reaches it', () => {
    const { placed } = placeTimed([timed('Drop-off', 8, 8.25), timed('Call', 8.25, 9)], day, 0.5);
    expect(placed.map((p) => [p.event.title, p.lane, p.lanes])).toEqual([
      ['Drop-off', 0, 2],
      ['Call', 1, 2]
    ]);
  });

  it('leaves all-day events out, and moves events from the last hour on to later', () => {
    const allDay = { title: 'Trip', all_day: true, start: '2026-12-01', end: '2026-12-02' };
    const { placed, later } = placeTimed([allDay, timed('Dinner', 18.5, 20), timed('Movie night', 20, 22)], day);
    expect(placed.map((p) => p.event.title)).toEqual(['Dinner']);
    expect(later.map((e) => e.title)).toEqual(['Movie night']);
  });
});

describe('firstHour', () => {
  it('is 7 AM unless an event starts earlier', () => {
    expect(firstHour([placeTimed([timed('Gym', 7.5, 8.5)], day)])).toBe(FIRST_HOUR);
    expect(firstHour([placeTimed([], day), placeTimed([timed('Run', 5.5, 6.5)], day)])).toBe(5);
  });
});

describe('laterLabel', () => {
  it('names one event with its time, or counts several', () => {
    expect(laterLabel([])).toBe('');
    expect(laterLabel([timed('Movie night', 20, 22)])).toBe('Movie night, 8:00 PM');
    expect(laterLabel([timed('A', 20, 21), timed('B', 21, 22)])).toBe('2 more later');
  });
});

describe('rangeLabel', () => {
  it('gives the start and end times', () => {
    expect(rangeLabel(timed('Gym', 7.5, 8.5))).toBe('7:30 AM to 8:30 AM');
  });
});
