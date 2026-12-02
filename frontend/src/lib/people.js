// The person filter: what a bubble shows, and which events are left once people are hidden.

import { eventColors } from './week.js';

/** The letter in a person's bubble: their avatar if it is set, or the first letter of their name. */
export function initial(person) {
  const text = (person.avatar || person.name || '').trim();
  return text.charAt(0).toUpperCase();
}

/** The CSS color of a person's bubble and ring. Unknown colors use slate, like events do. */
export const personColor = (person) => eventColors({ color: person.color }).dot;

/** Ids of the people who are hidden. */
export function hiddenIds(people) {
  return new Set(people.filter((p) => p.visible === false).map((p) => p.id));
}

/** Events without the hidden people's. Events with no person always show. */
export function visibleEvents(events, hidden) {
  if (hidden.size === 0) return events;
  return events.filter((event) => event.person_id == null || !hidden.has(event.person_id));
}

/** The people list with one person's `visible` changed, leaving the rest as they were. */
export function withVisible(people, id, visible) {
  return people.map((p) => (p.id === id ? { ...p, visible } : p));
}
