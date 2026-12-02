import { describe, expect, it } from 'vitest';
import {
  checkedDay,
  coordinateWords,
  locationRow,
  needsLocationSetup,
  offsetWords,
  pickedLead,
  placeRows,
  regionLine,
  timeIn,
  townWords,
  zoneName
} from './location.js';

process.env.TZ = 'America/New_York';

const PORTLAND = {
  id: 5746545,
  name: 'Portland',
  region: 'Oregon',
  country: 'United States',
  latitude: 45.5234,
  longitude: -122.6762,
  timezone: 'America/Los_Angeles',
  population: 652503,
  utc_offset_minutes: -480,
  sunrise: '2026-12-02T15:29:00Z',
  sunset: '2026-12-03T00:29:00Z'
};
const PORTO = { ...PORTLAND, name: 'Porto', region: 'Porto', country: 'Portugal' };
const NOW = new Date('2026-12-02T17:41:00Z');

describe('town words', () => {
  it('names the town with its region', () => {
    expect(townWords(PORTLAND)).toBe('Portland, Oregon');
    expect(regionLine(PORTLAND)).toBe('Oregon, United States');
  });

  it('uses the country when the region has the town’s own name', () => {
    expect(townWords(PORTO)).toBe('Porto, Portugal');
    expect(regionLine(PORTO)).toBe('Porto, Portugal');
  });

  it('copes with a town that has no region', () => {
    expect(townWords({ ...PORTLAND, region: '' })).toBe('Portland, United States');
    expect(regionLine({ ...PORTLAND, region: '' })).toBe('United States');
    expect(townWords(null)).toBeNull();
  });

  it('shows coordinates as in the design', () => {
    expect(coordinateWords(PORTLAND)).toBe('45.5° N, 122.7° W');
  });
});

describe('time zone words', () => {
  it('names a zone the way people say it', () => {
    expect(zoneName('America/Los_Angeles', NOW)).toBe('Pacific Time');
  });

  it('falls back to the zone id', () => {
    expect(zoneName('Not/AZone', NOW)).toBe('Not/AZone');
  });

  it('writes offsets with a real minus and half hours', () => {
    expect(offsetWords(-480)).toBe('UTC−8');
    expect(offsetWords(330)).toBe('UTC+5:30');
    expect(offsetWords(0)).toBe('UTC');
  });

  it('shows sun times in the town’s own zone, not the wall’s', () => {
    expect(timeIn(PORTLAND.sunrise, PORTLAND.timezone)).toBe('7:29 AM');
    expect(timeIn(PORTLAND.sunset, PORTLAND.timezone)).toBe('4:29 PM');
  });
});

describe('place card', () => {
  it('has the town, coordinates, zone and sun times', () => {
    expect(placeRows(PORTLAND, { now: NOW })).toEqual([
      { icon: 'place', words: 'Portland', sub: 'Oregon, United States' },
      { icon: 'list', words: '45.5° N, 122.7° W', sub: 'Latitude and longitude' },
      { icon: 'time', words: 'Pacific Time', sub: 'Time zone, UTC−8' },
      { icon: 'light', words: 'Sunrise 7:29 AM', sub: 'Today' },
      { icon: 'dark', words: 'Sunset 4:29 PM', sub: 'Today' }
    ]);
  });

  it('shows when Set automatically last checked instead of the sun', () => {
    const rows = placeRows(PORTLAND, { checkedAt: '2026-12-02T17:12:00Z', now: NOW });
    expect(rows.at(-1)).toEqual({ icon: 'sync', words: 'Checked at 9:12 AM', sub: 'Today, from ipapi.co' });
    expect(rows).toHaveLength(4);
  });

  it('says yesterday or the date for an older check', () => {
    expect(checkedDay('2026-12-01T17:12:00Z', PORTLAND.timezone, NOW)).toBe('Yesterday, from ipapi.co');
    expect(checkedDay('2026-11-28T17:12:00Z', PORTLAND.timezone, NOW)).toBe('Nov 28, from ipapi.co');
  });
});

describe('picked page', () => {
  it('says a found place keeps itself up to date', () => {
    expect(pickedLead(PORTLAND, { found: true, now: NOW })).toContain('Found from your internet address');
    expect(pickedLead(PORTLAND, { found: true, now: NOW })).toContain('Pacific Time');
  });

  it('asks to save a town picked by hand', () => {
    expect(pickedLead(PORTLAND, { now: NOW })).toMatch(/Save to use it\.$/);
  });

  it('doesn’t ask to save on first run, where the button is Continue', () => {
    expect(pickedLead(PORTLAND, { setup: true, now: NOW })).toMatch(/sunrise here\.$/);
  });
});

describe('the Location row on the Device tab', () => {
  const settings = { latitude: 45.5234, longitude: -122.6762, location_auto: false };

  it('names the town', () => {
    expect(locationRow(settings, PORTLAND).value).toBe('Portland, Oregon');
  });

  it('shows typed coordinates, or Not set', () => {
    expect(locationRow(settings, null).value).toBe('45.5° N, 122.7° W');
    expect(locationRow({ latitude: null, longitude: null }, null).value).toBe('Not set');
  });

  it('says when it is set automatically', () => {
    expect(locationRow({ ...settings, location_auto: true }, PORTLAND).hint).toMatch(/^Set automatically/);
    expect(locationRow(settings, PORTLAND).hint).toMatch(/^Sets the time zone/);
  });
});

describe('first run', () => {
  const unset = { latitude: null, longitude: null };

  it('asks for the location on first run when none is set', () => {
    expect(needsLocationSetup({ firstRun: true, settings: unset, skipped: false })).toBe(true);
  });

  it('doesn’t ask once set, skipped, with calendars, or before settings load', () => {
    expect(needsLocationSetup({ firstRun: true, settings: { latitude: 1, longitude: 1 }, skipped: false })).toBe(false);
    expect(needsLocationSetup({ firstRun: true, settings: unset, skipped: true })).toBe(false);
    expect(needsLocationSetup({ firstRun: false, settings: unset, skipped: false })).toBe(false);
    expect(needsLocationSetup({ firstRun: true, settings: null, skipped: false })).toBe(false);
  });
});
