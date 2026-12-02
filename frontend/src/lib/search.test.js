import { describe, expect, it } from 'vitest';
import { eventDay, goToLabel, nothingLabel, panelSpace, resultGroups, whenLabel } from './search.js';

const now = new Date(2026, 11, 1, 9, 41);
const at = (d, h, m = 0) => new Date(2026, 11, d, h, m).toISOString();
const timed = (id, title, d, h, person_id = 1) => ({ id, title, person_id, all_day: false, start: at(d, h), end: at(d, h + 1) });
const allDay = (id, title, start, end, person_id = 1) => ({ id, title, person_id, all_day: true, start, end });

describe('resultGroups', () => {
  // Day -1 of December is November 29.
  const soccer = [timed(1, 'Soccer practice', 1, 15), timed(2, 'Soccer practice', 2, 15), timed(3, 'Soccer game', -1, 14)];

  it('splits coming up from earlier, keeping the server order', () => {
    const groups = resultGroups({ day: null, events: soccer }, now, new Set());
    expect(groups.map(([name, list]) => [name, list.map((e) => e.id)])).toEqual([
      ['Coming up', [1, 2]],
      ['Earlier', [3]]
    ]);
  });

  it('counts an event still going on as coming up', () => {
    const going = timed(4, 'Gym', 1, 9);
    expect(resultGroups({ events: [going] }, now, new Set())[0][0]).toBe('Coming up');
  });

  it('leaves out hidden people and empty groups', () => {
    const events = [timed(1, 'Gym', 2, 7, 1), timed(2, 'Swim', 2, 8, 2)];
    expect(resultGroups({ events }, now, new Set([2]))).toEqual([['Coming up', [events[0]]]]);
    expect(resultGroups({ events: [] }, now, new Set())).toEqual([]);
    expect(resultGroups(null, now, new Set())).toEqual([]);
  });

  it('puts a day search under On this day, and a month search has no list', () => {
    const events = [allDay(1, 'Grandma visiting', '2026-12-02', '2026-12-05'), timed(2, 'Movie night', 4, 19)];
    expect(resultGroups({ day: '2026-12-04', span: 'day', events }, now, new Set())).toEqual([['On this day', events]]);
    expect(resultGroups({ day: '2026-12-01', span: 'month', events: [] }, now, new Set())).toEqual([]);
  });
});

describe('labels', () => {
  it('says when each result is', () => {
    expect(whenLabel(timed(1, 'Soccer', 1, 15), now)).toBe('Today, 3:00 PM');
    expect(whenLabel({ all_day: false, start: at(2, 15, 30), end: at(2, 17) }, now)).toBe('Wed, Dec 2, 3:30 PM');
    expect(whenLabel(allDay(1, 'Grandma', '2026-12-04', '2026-12-05'), now)).toBe('Fri, Dec 4, all day');
    expect(whenLabel(allDay(1, 'New year', '2027-01-01', '2027-01-02'), now)).toBe('Fri, Jan 1, 2027, all day');
  });

  it('names the day, month or year to go to', () => {
    expect(goToLabel({ day: '2026-12-04', span: 'day' }, now)).toBe('Friday, December 4');
    expect(goToLabel({ day: '2027-12-24', span: 'day' }, now)).toBe('Friday, December 24, 2027');
    expect(goToLabel({ day: '2026-12-01', span: 'month' }, now)).toBe('December');
    expect(goToLabel({ day: '2027-03-01', span: 'month' }, now)).toBe('March 2027');
    expect(goToLabel({ day: '2027-01-01', span: 'year' }, now)).toBe('2027');
  });

  it('says nothing matched, in the words typed', () => {
    expect(nothingLabel(' karate ')).toBe('No events match “karate”');
  });
});

describe('eventDay', () => {
  it('is the local day the event starts', () => {
    expect(eventDay(timed(1, 'Soccer', 2, 15))).toEqual(new Date(2026, 11, 2));
    expect(eventDay(allDay(1, 'Grandma', '2026-12-02', '2026-12-05'))).toEqual(new Date(2026, 11, 2));
  });
});

describe('panelSpace', () => {
  // Bug: with the keyboard up the calendar stopped at the keyboard's top edge and the keyboard
  // popped over it, so it slid half way and vanished. It has to leave the screen.
  it('pushes the calendar out of the bottom while the keyboard is up', () => {
    const space = panelSpace({ open: true, keyboardUp: true, stage: 660, keyboard: 286 });
    // The stage starts 116 px down a 800 px screen; the calendar sits below the panel and gap.
    expect(116 + space.height + space.gap).toBeGreaterThanOrEqual(800);
    // And the panel itself ends 16 px above the keyboard.
    expect(116 + space.height).toBe(800 - 286 - 16);
  });

  it('shows the calendar under a 380 px panel after Done, and nothing when closed', () => {
    expect(panelSpace({ open: true, keyboardUp: false, stage: 660, keyboard: 286 })).toEqual({ height: 380, gap: 16 });
    expect(panelSpace({ open: false, keyboardUp: true, stage: 660, keyboard: 286 })).toEqual({ height: 0, gap: 0 });
  });
});
