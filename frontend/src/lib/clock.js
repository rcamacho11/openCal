// The header clock and date, in the device's time zone. English only for version 1 (NFR-11).

// Built on each call, so they follow the device's time zone if it changes.
const TIME = { hour: 'numeric', minute: '2-digit', hour12: true };
const DATE = { weekday: 'long', month: 'long', day: 'numeric' };

// { time: '9:41', ampm: 'AM' }
export function clockParts(date) {
  const parts = new Intl.DateTimeFormat('en-US', TIME).formatToParts(date);
  const pick = (type) => parts.find((p) => p.type === type)?.value ?? '';
  return { time: `${pick('hour')}:${pick('minute')}`, ampm: pick('dayPeriod').toUpperCase() };
}

// 'Tuesday, December 1'
export function longDate(date) {
  return new Intl.DateTimeFormat('en-US', DATE).format(date);
}

// '9:12 AM'
export function shortTime(date) {
  const { time, ampm } = clockParts(date);
  return `${time} ${ampm}`;
}

// Milliseconds until the next minute starts, so the clock turns over on time.
export function msToNextMinute(date) {
  return 60_000 - (date.getSeconds() * 1000 + date.getMilliseconds());
}
