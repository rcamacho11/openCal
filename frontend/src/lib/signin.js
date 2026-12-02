// Sign in to a calendar account (Figma "Sign in / 1 choose service" to "8 pick calendars"): the
// services, the 2FA code, and the calendars to add. The screen is settings/ProtonSignIn.svelte.
// The password is never kept here: it lives only in the screen's field while it is sent.

/** The services on "Which calendar do you use?". Only Proton works so far (V1). */
export const SERVICES = [
  { key: 'proton', name: 'Proton', note: 'Proton Calendar. Works on the free plan.', ready: true },
  { key: 'google', name: 'Google', note: 'Google Calendar, for Gmail and Google Workspace accounts.', ready: false },
  { key: 'outlook', name: 'Outlook', note: 'Outlook.com, Hotmail and Microsoft 365 calendars.', ready: false },
  { key: 'icloud', name: 'iCloud', note: 'Apple Calendar from your iPhone, iPad or Mac.', ready: false }
];

export const CODE_LENGTH = 6;

/** A digit typed on the 2FA pad. The code stops at 6 digits. */
export const typeDigit = (code, digit) => (code.length < CODE_LENGTH && /^\d$/.test(digit) ? code + digit : code);

/** Delete on the 2FA pad. */
export const deleteDigit = (code) => code.slice(0, -1);

export const codeReady = (code) => new RegExp(`^\\d{${CODE_LENGTH}}$`).test(code);

/** "Add 4 calendars", "Add 1 calendar". */
export function addLabel(count) {
  if (count === 0) return 'Add calendars';
  return `Add ${count} calendar${count === 1 ? '' : 's'}`;
}

/**
 * Each calendar the account can see, ready to pick: on, and given to `personId` (the person
 * whose Add calendar was tapped), or the first person. Calendars already on the wall are left
 * out, so signing in again doesn't add them twice.
 */
export function startPicks(calendars, people, personId, sources = [], accountId = null) {
  const owner = personId ?? people[0]?.id ?? null;
  const taken = new Set(
    sources.filter((s) => accountId != null && s.account_id === accountId).map((s) => s.name)
  );
  return calendars
    .filter((c) => !taken.has(c.name))
    .map((c) => ({ id: c.id, name: c.name, color: c.color ?? null, on: true, person: owner }));
}

/** The words for a failed sign-in step. The server's words when it sent some, else a plain line. */
export function plainError(error, fallback = 'openCal couldn’t reach the service. Check the Wi-Fi and try again.') {
  return error?.status ? error.message : fallback;
}
