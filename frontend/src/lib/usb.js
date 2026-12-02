// Import a calendar file from a USB stick (Figma "Import / 1 plug in" to "4 can't read"): the
// words for the files found, their sizes, and what a file holds. The screen is
// settings/ImportFile.svelte.

export const MAX_MB = 10;
export const LOOK_EVERY_MS = 2_000;

// Made on each call, so it always uses the device's time zone as it is now.
const SHORT_DAY = { format: (date) => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' }).format(date) };

/** "42 KB", "14 MB", "512 bytes". */
export function sizeWords(bytes) {
  if (bytes < 1024) return `${bytes} byte${bytes === 1 ? '' : 's'}`;
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

/** "Saved Nov 28", in the device's time zone. */
export const savedWords = (iso) => `Saved ${SHORT_DAY.format(new Date(iso))}`;

/** The line under a file's name that can't be picked: "14 MB. Files can be up to 10 MB." */
export const tooBigWords = (file) => `${sizeWords(file.size)}. Files can be up to ${MAX_MB} MB.`;

/** "Found 4 calendar files on the USB stick. Tap one to import it." */
export function foundWords(count) {
  if (count === 0) return 'There are no calendar files on this USB stick. Export the calendar as an .ics file and save it there.';
  if (count === 1) return 'Found 1 calendar file on the USB stick. Tap it to import it.';
  return `Found ${count} calendar files on the USB stick. Tap one to import it.`;
}

// "2026-09-02" is a calendar day, so it is read as that day here, not as UTC midnight.
function day(text) {
  const [y, m, d] = text.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** "46 events, from Sep 2 to Jun 12", from GET /api/usb/files/{id}. */
export function previewWords(preview) {
  const n = preview.events;
  if (!n) return 'No events in this file';
  const count = `${n} event${n === 1 ? '' : 's'}`;
  if (!preview.first) return count;
  const first = SHORT_DAY.format(day(preview.first));
  const last = preview.last ? SHORT_DAY.format(day(preview.last)) : first;
  return first === last ? `${count}, on ${first}` : `${count}, from ${first} to ${last}`;
}

/** A name to start with: "school-events.ics" becomes "School events". */
export function calendarName(fileName) {
  const words = fileName
    .replace(/\.ics$/i, '')
    .replace(/[-_.]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!words) return 'Imported calendar';
  return (words.charAt(0).toUpperCase() + words.slice(1)).slice(0, 80);
}
