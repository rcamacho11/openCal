import { describe, expect, it } from 'vitest';
import { hiddenIds, initial, personColor, visibleEvents, withVisible } from './people.js';

const people = [
  { id: 1, name: 'Alex', color: 'blue', avatar: 'A', visible: true },
  { id: 2, name: 'maya', color: 'rose', avatar: null, visible: false },
  { id: 3, name: 'Leo', color: 'green', avatar: 'L', visible: true }
];

describe('initial', () => {
  it('uses the avatar letter, or the first letter of the name', () => {
    expect(initial(people[0])).toBe('A');
    expect(initial(people[1])).toBe('M');
  });

  it('is empty when there is nothing to show', () => {
    expect(initial({ name: '', avatar: null })).toBe('');
  });
});

describe('personColor', () => {
  it('maps a color key to its dot token', () => {
    expect(personColor(people[1])).toBe('var(--person-rose)');
  });

  it('falls back to slate for a color it does not know', () => {
    expect(personColor({ color: 'red; background: url(x)' })).toBe('var(--person-slate)');
  });
});

describe('hiddenIds', () => {
  it('holds only the people who are hidden', () => {
    expect([...hiddenIds(people)]).toEqual([2]);
  });
});

describe('visibleEvents', () => {
  const events = [
    { id: 'a', person_id: 1 },
    { id: 'b', person_id: 2 },
    { id: 'c', person_id: null },
    { id: 'd', person_id: 3 }
  ];

  it("drops a hidden person's events", () => {
    expect(visibleEvents(events, new Set([2])).map((e) => e.id)).toEqual(['a', 'c', 'd']);
  });

  it('keeps events with no person', () => {
    expect(visibleEvents(events, new Set([1, 2, 3])).map((e) => e.id)).toEqual(['c']);
  });

  it('returns the same list when nobody is hidden', () => {
    expect(visibleEvents(events, new Set())).toBe(events);
  });
});

describe('withVisible', () => {
  it('changes one person and leaves the list it was given alone', () => {
    const next = withVisible(people, 2, true);
    expect(next[1].visible).toBe(true);
    expect(people[1].visible).toBe(false);
    expect(next[0]).toBe(people[0]);
  });
});
