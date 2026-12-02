import { describe, expect, it } from 'vitest';
import {
  addDay,
  canChangeOne,
  deleteFailure,
  eventBody,
  formFromEvent,
  hourOf,
  lengthLabel,
  moveStart,
  newForm,
  onlyThisLabel,
  pickerDayLabel,
  pickerDays,
  problem,
  saveFailure,
  serviceName,
  shortDate,
  timeText,
  waitForVersion,
  withDay,
  withHour,
  withMinute,
  writableCalendars
} from './editor.js';

const local = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min);
const form = (over = {}) => ({
  title: 'Soccer practice',
  sourceId: 3,
  allDay: false,
  start: local(2026, 12, 1, 15, 30),
  end: local(2026, 12, 1, 17),
  location: '',
  description: '',
  ...over
});

describe('writableCalendars', () => {
  it('keeps calendars that are on and have editing turned on', () => {
    const sources = [
      { id: 1, enabled: true, writable: true },
      { id: 2, enabled: true, writable: false },
      { id: 3, enabled: false, writable: true }
    ];
    expect(writableCalendars(sources).map((s) => s.id)).toEqual([1]);
  });
});

describe('addDay', () => {
  const now = local(2026, 12, 1, 9, 41);

  it('uses today when it is on screen', () => {
    expect(addDay('Week', now, now, Array.from({ length: 7 }, (_, i) => local(2026, 11, 29 + i)))).toEqual(local(2026, 12, 1));
    expect(addDay('Month', local(2026, 12, 15), now, [])).toEqual(local(2026, 12, 1));
  });

  it('uses the day, the first day of the week or the 1st of the month otherwise', () => {
    expect(addDay('Day', local(2026, 12, 9, 14), now, [])).toEqual(local(2026, 12, 9));
    expect(addDay('Week', local(2026, 12, 9), now, Array.from({ length: 7 }, (_, i) => local(2026, 12, 6 + i)))).toEqual(local(2026, 12, 6));
    expect(addDay('Month', local(2027, 1, 20), now, [])).toEqual(local(2027, 1, 1));
  });
});

describe('newForm', () => {
  it('starts today at the next whole hour, for an hour, on the first writable calendar', () => {
    const f = newForm(local(2026, 12, 1), local(2026, 12, 1, 9, 41), [{ id: 7 }, { id: 8 }]);
    expect(f.start).toEqual(local(2026, 12, 1, 10));
    expect(f.end).toEqual(local(2026, 12, 1, 11));
    expect(f.sourceId).toBe(7);
    expect(f.title).toBe('');
  });

  it('starts another day at 9 AM', () => {
    const f = newForm(local(2026, 12, 5), local(2026, 12, 1, 9, 41), [{ id: 7 }]);
    expect(f.start).toEqual(local(2026, 12, 5, 9));
  });
});

describe('formFromEvent', () => {
  it('reads a timed event in local time', () => {
    const f = formFromEvent({
      source_id: 3,
      title: 'Soccer practice',
      all_day: false,
      start: local(2026, 12, 1, 15, 30).toISOString(),
      end: local(2026, 12, 1, 17).toISOString(),
      location: 'Riverside Park',
      description: null
    });
    expect(f).toEqual(form({ location: 'Riverside Park' }));
  });

  it('gives an all-day event its last day as the end', () => {
    const f = formFromEvent({ source_id: 3, title: 'Trip', all_day: true, start: '2026-12-02', end: '2026-12-05' });
    expect(f.allDay).toBe(true);
    expect(f.start.getDate()).toBe(2);
    expect(f.end.getDate()).toBe(4);
  });
});

describe('eventBody', () => {
  it('sends UTC times and the calendar for a new event', () => {
    const body = eventBody(form({ title: '  Pizza night ', location: ' ' }));
    expect(body).toEqual({
      title: 'Pizza night',
      start: local(2026, 12, 1, 15, 30).toISOString().replace('.000', ''),
      end: local(2026, 12, 1, 17).toISOString().replace('.000', ''),
      all_day: false,
      location: null,
      description: null,
      source_id: 3
    });
  });

  it('sends dates with the day after as the end for all day', () => {
    const body = eventBody(form({ allDay: true, start: local(2026, 12, 2, 9), end: local(2026, 12, 4, 10) }));
    expect(body.start).toBe('2026-12-02');
    expect(body.end).toBe('2026-12-05');
  });

  it('sends the scope instead of the calendar for a change', () => {
    const body = eventBody(form(), { scope: 'series' });
    expect(body.scope).toBe('series');
    expect(body).not.toHaveProperty('source_id');
  });
});

describe('problem', () => {
  it('needs a title', () => {
    expect(problem(form({ title: '  ' }))).toBe('Add a title.');
  });

  it('needs the end after the start', () => {
    expect(problem(form({ end: local(2026, 12, 1, 15, 30) }))).toBe('The end must be after the start.');
  });

  it('lets a one day all-day event through', () => {
    expect(problem(form({ allDay: true, start: local(2026, 12, 1, 9), end: local(2026, 12, 1, 10) }))).toBeNull();
  });

  it('is null for a good form', () => {
    expect(problem(form())).toBeNull();
  });
});

describe('lengthLabel', () => {
  it('gives hours and minutes', () => {
    expect(lengthLabel(form())).toBe('1 hr 30 min');
    expect(lengthLabel(form({ end: local(2026, 12, 1, 16, 30) }))).toBe('1 hr');
    expect(lengthLabel(form({ end: local(2026, 12, 1, 16, 15) }))).toBe('45 min');
  });

  it('gives days for long and all-day events', () => {
    expect(lengthLabel(form({ end: local(2026, 12, 2, 17, 30) }))).toBe('1 day 2 hr');
    expect(lengthLabel(form({ allDay: true, end: local(2026, 12, 3) }))).toBe('3 days');
  });

  it('is empty when the end is before the start', () => {
    expect(lengthLabel(form({ end: local(2026, 12, 1, 14) }))).toBe('');
  });
});

describe('moveStart', () => {
  it('keeps the length', () => {
    const f = moveStart(form(), local(2026, 12, 2, 9));
    expect(f.end).toEqual(local(2026, 12, 2, 10, 30));
  });
});

describe('labels', () => {
  it('writes dates and times like the design', () => {
    expect(shortDate(local(2026, 12, 1))).toBe('Tue, Dec 1');
    expect(timeText(local(2026, 12, 1, 15, 30))).toBe('3:30 PM');
    expect(pickerDayLabel(local(2026, 11, 29))).toBe('Sun 29');
  });
});

describe('time picker', () => {
  it('shows the week holding the day, from Sunday', () => {
    const days = pickerDays(local(2026, 12, 1, 15));
    expect(days.map((d) => d.getDate())).toEqual([29, 30, 1, 2, 3, 4, 5]);
  });

  it('reads and sets the hour in 12 hour time', () => {
    expect(hourOf(local(2026, 12, 1, 15))).toEqual({ hour: 3, pm: true });
    expect(hourOf(local(2026, 12, 1, 0))).toEqual({ hour: 12, pm: false });
    expect(withHour(local(2026, 12, 1, 15, 30), 12, false).getHours()).toBe(0);
    expect(withHour(local(2026, 12, 1, 9), 12, true).getHours()).toBe(12);
    expect(withHour(local(2026, 12, 1, 9, 30), 4, true)).toEqual(local(2026, 12, 1, 16, 30));
  });

  it('sets the day and the minutes and keeps the rest', () => {
    expect(withDay(local(2026, 12, 1, 15, 30), local(2027, 1, 4))).toEqual(local(2027, 1, 4, 15, 30));
    expect(withMinute(local(2026, 12, 1, 15, 30), 45)).toEqual(local(2026, 12, 1, 15, 45));
  });
});

describe('repeating events', () => {
  it('lets only Proton refuse changing one repeat', () => {
    expect(canChangeOne({ provider: 'proton' })).toBe(false);
    expect(canChangeOne({ provider: 'icloud' })).toBe(true);
  });

  it('names the one day', () => {
    expect(onlyThisLabel({ all_day: false, start: local(2026, 12, 1, 15).toISOString(), end: local(2026, 12, 1, 16).toISOString() })).toBe(
      'Only Tuesday, December 1'
    );
  });
});

describe('saveFailure', () => {
  it('names the service and keeps the server words for a refused save', () => {
    const error = Object.assign(new Error('Could not save the change. Nothing was changed. Proton did not answer'), { status: 502 });
    expect(saveFailure(error, { provider: 'proton' })).toEqual({
      title: 'Couldn’t save to Proton',
      text: 'Could not save the change. Nothing was changed. Proton did not answer. Your changes are still here. Tap Save to try again.'
    });
  });

  it('says openCal could not be reached when nothing answered', () => {
    expect(saveFailure(new TypeError('Failed to fetch'), { provider: 'icloud' }).title).toBe('Couldn’t reach openCal');
  });

  it('says a calendar became read only', () => {
    const error = Object.assign(new Error('This calendar is read only'), { status: 403 });
    expect(saveFailure(error, null).title).toBe('This calendar is read only');
  });

  it('falls back to "the calendar" for an unknown service', () => {
    expect(serviceName({ provider: 'ics' })).toBe('the calendar');
  });
});

describe('deleteFailure', () => {
  it('keeps the server words and asks to try again when the service failed', () => {
    const error = Object.assign(new Error('Could not save the change. Nothing was changed'), { status: 502 });
    expect(deleteFailure(error)).toBe('Could not save the change. Nothing was changed. Try again.');
  });

  it('says openCal could not be reached when nothing answered', () => {
    expect(deleteFailure(new TypeError('Failed to fetch'))).toBe('Couldn’t reach openCal. Nothing was deleted. Try again.');
  });

  it('gives a refusal as it is', () => {
    expect(deleteFailure(Object.assign(new Error('This calendar is read only'), { status: 403 }))).toBe('This calendar is read only.');
  });
});

describe('waitForVersion', () => {
  it('resolves true once sync_version changes', async () => {
    const answers = [{ sync_version: 4 }, { sync_version: 4 }, { sync_version: 5 }];
    const check = async () => answers.shift();
    await expect(waitForVersion({ before: 4, check, wait: async () => {} })).resolves.toBe(true);
  });

  it('keeps asking through failures and gives up after the limit', async () => {
    let asked = 0;
    const check = async () => {
      asked += 1;
      throw new Error('offline');
    };
    await expect(waitForVersion({ before: 4, check, everyMs: 1000, limitMs: 3000, wait: async () => {} })).resolves.toBe(false);
    expect(asked).toBe(4);
  });
});
