// Sign in to a calendar account (Figma "Sign in / 1 choose service" to "12 icloud"): the
// services, the steps for services added by link, the 2FA code, and the calendars to add. The screen is
// settings/SignIn.svelte. Passwords are never kept here: they live only in the screen's field
// while they are sent.

/**
 * The services on "Which calendar do you use?". Google and Outlook show how to add their share
 * link instead of signing in (LINK_STEPS).
 */
export const SERVICES = [
  { key: 'proton', name: 'Proton', note: 'Proton Calendar. Works on the free plan.', ready: true },
  { key: 'google', name: 'Google', note: 'Google Calendar, added with its share link. Read only.', ready: true },
  { key: 'outlook', name: 'Outlook', note: 'Outlook.com, Hotmail and Microsoft 365, added with its share link. Read only.', ready: true },
  { key: 'icloud', name: 'iCloud', note: 'Apple Calendar from your iPhone, iPad or Mac.', ready: true }
];

/** The service a signed-in account belongs to, for Reconnect. */
export const serviceOf = (account) =>
  ({ proton: 'proton', microsoft: 'outlook', icloud: 'icloud' })[account?.provider] ?? 'proton';

/**
 * Services openCal adds by their link instead of a sign-in: the steps to copy it on a computer.
 * Google's code sign-in doesn't allow calendars, and Outlook's needs openCal registered with
 * Microsoft, so both use Paste a share link and show read only.
 */
export const LINK_STEPS = {
  google: {
    name: 'Google',
    title: 'Add Google with its share link',
    lead: 'Google doesn’t let openCal sign in to calendars, so each calendar is added with its secret address. It shows here read only.',
    head: 'On a computer, at calendar.google.com',
    steps: [
      'Click the gear, then Settings',
      'Under Settings for my calendars, click your name, then Integrate calendar',
      'Copy Secret address in iCal format, the one with dots, not the public one',
      'Back here, tap Paste the link and add it'
    ],
    noteIcon: 'share link',
    note: 'Calendars you subscribed to, like sports or holidays, have no secret address. Use the link you subscribed with.'
  },
  outlook: {
    name: 'Outlook',
    title: 'Add Outlook with its share link',
    lead: 'Outlook gives each calendar a link you can publish, so there’s nothing to sign in to. It shows here read only.',
    head: 'On a computer, at outlook.com',
    steps: [
      'Click the gear, then Calendar, then Shared calendars',
      'Under Publish a calendar, pick the calendar and Can view all details, then Publish',
      'Copy the ICS link, not the HTML one',
      'Back here, tap Paste the link and add it'
    ],
    noteIcon: 'problem',
    note: 'Work and school accounts may have publishing turned off. Ask whoever runs your Microsoft 365.'
  }
};

/**
 * The steps of "Signing in". Proton checks the password and unlocks encrypted calendars, the
 * others only sign in. `progress` counts the steps already done.
 */
export function signingSteps(service, progress) {
  const steps =
    service === 'proton'
      ? [
          ['password', 'Password checked', 'Checking your password'],
          ['unlock', 'Calendars unlocked', 'Unlocking your calendars'],
          ['find', 'Calendars found', 'Finding your calendars']
        ]
      : [
          ['signin', 'Signed in', 'Signing in'],
          ['find', 'Calendars found', 'Finding your calendars']
        ];
  return steps.map(([key, done, doing], i) => ({
    key,
    state: i < progress ? 'done' : i === progress ? 'active' : 'waiting',
    words: i < progress ? done : doing
  }));
}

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
    .map((c) => ({
      id: c.id,
      name: c.name,
      color: c.color ?? null,
      canWrite: c.can_write !== false,
      on: true,
      person: owner
    }));
}

/** The words for a failed sign-in step. The server's words when it sent some, else a plain line. */
export function plainError(error, fallback = 'openCal couldn’t reach the service. Check the Wi-Fi and try again.') {
  return error?.status ? error.message : fallback;
}
