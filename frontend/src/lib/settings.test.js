import { describe, expect, it } from 'vitest';
import {
  calendarColor,
  calendarColorHint,
  calendarCount,
  calendarsOf,
  colorName,
  googlePublic,
  locationWords,
  movePerson,
  nextColor,
  nextThemeMode,
  parseLocation,
  personSummary,
  placeWords,
  renameChanges,
  rowStatus,
  sheetStatus,
  sourceChip,
  themeHint,
  unassigned
} from './settings.js';

process.env.TZ = 'America/New_York';

const PEOPLE = [
  { id: 1, name: 'Alex', color: 'blue', avatar: 'A', sort_order: 0 },
  { id: 2, name: 'Jordan', color: 'purple', avatar: 'J', sort_order: 1 },
  { id: 3, name: 'Maya', color: 'rose', avatar: 'M', sort_order: 2 }
];

const NOW = new Date('2026-12-01T14:41:00Z');

const source = (fields) => ({
  id: 1,
  name: 'Soccer club',
  person_id: 1,
  provider: 'ics',
  source_label: 'Share link',
  enabled: true,
  account_status: 'ok',
  last_error: null,
  last_synced_at: '2026-12-01T14:39:00Z',
  color_override: null,
  event_count: 52,
  ...fields
});

describe('people', () => {
  it('names the color and the place on the people bar', () => {
    expect(personSummary(PEOPLE[0], PEOPLE)).toBe('Blue, first on the people bar');
    expect(personSummary(PEOPLE[1], PEOPLE)).toBe('Purple, second on the people bar');
    expect(personSummary(PEOPLE[2], PEOPLE)).toBe('Rose, last on the people bar');
    expect(placeWords(PEOPLE[0], PEOPLE)).toBe('First of 3');
    expect(colorName('#123456')).toBe('Own color');
  });

  it('moves a person left or right and saves only the places that changed', () => {
    const right = movePerson(PEOPLE, 1, 1);
    expect(right.people.map((p) => p.name)).toEqual(['Jordan', 'Alex', 'Maya']);
    expect(right.changes).toEqual([
      { id: 2, sort_order: 0 },
      { id: 1, sort_order: 1 }
    ]);
    expect(movePerson(PEOPLE, 1, -1).changes).toEqual([]);
    expect(movePerson(PEOPLE, 3, 1).changes).toEqual([]);
  });

  it('renumbers places that tie, so a move always shows', () => {
    const tied = PEOPLE.map((p) => ({ ...p, sort_order: 0 }));
    const { people, changes } = movePerson(tied, 3, -1);
    expect(people.map((p) => p.id)).toEqual([1, 3, 2]);
    expect(changes).toEqual([
      { id: 3, sort_order: 1 },
      { id: 2, sort_order: 2 }
    ]);
  });

  it('gives a new person a color nobody has', () => {
    expect(nextColor(PEOPLE)).toBe('green');
    expect(nextColor([])).toBe('blue');
  });

  it('keeps a letter avatar in step with a new name', () => {
    expect(renameChanges(PEOPLE[0], 'Sam')).toEqual({ name: 'Sam', avatar: 'S' });
    expect(renameChanges({ ...PEOPLE[0], avatar: '/avatars/a.png' }, 'Sam')).toEqual({ name: 'Sam' });
  });
});

describe('calendars', () => {
  const sources = [source({ id: 1 }), source({ id: 2, person_id: 2 }), source({ id: 3, person_id: null }), source({ id: 4, person_id: 9 })];

  it('lists a person’s calendars and the ones with no one', () => {
    expect(calendarsOf(1, sources).map((s) => s.id)).toEqual([1]);
    expect(unassigned(sources, PEOPLE).map((s) => s.id)).toEqual([3, 4]);
    expect(calendarCount(0)).toBe('No calendars');
    expect(calendarCount(1)).toBe('1 calendar');
    expect(calendarCount(4)).toBe('4 calendars');
  });

  it('names where a calendar comes from', () => {
    expect(sourceChip(source({ provider: 'proton', source_label: 'Proton' }))).toBe('Proton');
    expect(sourceChip(source({}))).toBe('Share link');
    expect(sourceChip(source({ source_label: 'Imported file' }))).toBe('File');
  });

  it('says how each calendar is doing, like the design', () => {
    expect(rowStatus(source({}), NOW)).toEqual({ tone: 'success', words: 'Synced 2 min ago' });
    expect(rowStatus(source({ last_error: 'x' }), NOW)).toEqual({
      tone: 'error',
      words: 'Could not reach this link. Tap to check it.'
    });
    expect(rowStatus(source({ enabled: false, last_error: 'x' }), NOW)).toEqual({
      tone: 'muted',
      words: 'Turned off, so its events are hidden'
    });
    expect(rowStatus(source({ provider: 'proton', account_status: 'reconnect_needed', last_synced_at: '2026-11-30T23:05:00Z' }), NOW)).toEqual({
      tone: 'error',
      words: 'Waiting to reconnect. Showing events from Nov 30.'
    });
    expect(rowStatus(source({ last_synced_at: null }), NOW)).toEqual({ tone: 'muted', words: 'Syncing…' });
  });

  it('says more at the top of the sheet', () => {
    expect(sheetStatus(source({ last_error: 'x', last_synced_at: '2026-11-30T23:05:00Z' }), NOW).words).toBe(
      'Could not reach this link since Nov 30, 6:05 PM. Its events from then stay on the wall. If the link was turned off, replace it.'
    );
    expect(sheetStatus(source({ provider: 'proton', source_label: 'Proton' }), NOW).words).toBe('Synced 2 min ago. 52 events.');
  });

  it('says when Google won’t share a calendar that isn’t public', () => {
    const notPublic = source({ last_error: "Google says this calendar isn't public", last_synced_at: null });
    expect(sheetStatus(notPublic, NOW).words).toBe(
      'Google says this calendar isn’t public, so openCal can’t read it. Replace the link with its Secret address in iCal format, or the link you subscribed with.'
    );
    expect(rowStatus(notPublic, NOW).words).toBe('Could not reach this link. Tap to check it.');
  });

  it('spots Google’s public address when it is pasted', () => {
    expect(googlePublic('https://calendar.google.com/calendar/ical/abc%40group.calendar.google.com/public/basic.ics')).toBe(true);
    expect(googlePublic('webcal://calendar.google.com/calendar/ical/abc%40gmail.com/public/basic.ics')).toBe(true);
    expect(googlePublic('https://calendar.google.com/calendar/ical/abc%40gmail.com/private-0123abcd/basic.ics')).toBe(false);
    expect(googlePublic('https://example.com/public/basic.ics')).toBe(false);
    expect(googlePublic('not a link')).toBe(false);
  });

  it('never shows the server’s error words, which could name the link', () => {
    const words = rowStatus(source({ last_error: 'GET https://calendar.example/secret failed' }), NOW).words;
    expect(words).not.toContain('secret');
    expect(sheetStatus(source({ last_error: 'https://calendar.example/secret' }), NOW).words).not.toContain('secret');
  });

  it('uses the person’s color unless the calendar has its own', () => {
    expect(calendarColor(source({}), PEOPLE[0])).toBe('blue');
    expect(calendarColorHint(source({}), PEOPLE[0])).toBe('Same as Alex');
    expect(calendarColor(source({ color_override: 'teal' }), PEOPLE[0])).toBe('teal');
    expect(calendarColorHint(source({ color_override: 'teal' }), PEOPLE[0])).toBe('Its own color');
    expect(calendarColor(source({ person_id: null }), undefined)).toBe('slate');
  });
});

describe('display', () => {
  it('says when auto turns dark', () => {
    expect(themeHint('auto', { sunset: '2026-12-01T21:38:00Z' })).toBe(
      'Auto turns dark at sunset (4:38 PM today) and light at sunrise.'
    );
    expect(themeHint('light', {})).toBe('Stays light all day and night.');
  });

  it('goes round Auto, Light and Dark from the header button', () => {
    expect(nextThemeMode('auto')).toBe('light');
    expect(nextThemeMode('light')).toBe('dark');
    expect(nextThemeMode('dark')).toBe('auto');
  });

  it('writes and reads a location', () => {
    expect(locationWords(45.52, -122.68)).toBe('45.5° N, 122.7° W');
    expect(locationWords(-33.87, 151.21)).toBe('33.9° S, 151.2° E');
    expect(locationWords(null, null)).toBe(null);
    expect(parseLocation('45.52', '-122.68')).toEqual({ latitude: 45.52, longitude: -122.68 });
    expect(parseLocation('', ' ')).toEqual({ latitude: null, longitude: null });
    expect(parseLocation('95', '0').error).toBe('Latitude is a number from -90 to 90.');
    expect(parseLocation('45', 'west').error).toBe('Longitude is a number from -180 to 180.');
  });
});
