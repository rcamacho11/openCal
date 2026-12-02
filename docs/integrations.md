# Integrations

What each service offers, what openCal uses, and when. "Share link" means a secret .ics URL that anyone holding it can read.

| Service | V1: read | Read and write | Notes |
|---|---|---|---|
| Proton Calendar | Share link (paid plans), exported .ics file, or sign-in | V1: private API with SRP sign-in, any plan | No public API and no CalDAV. Share links need a paid plan. |
| Google Calendar | Secret iCal address | V4: Google Calendar API with OAuth | Workspace admins can turn off secret addresses. |
| Microsoft Outlook / 365 | Published calendar ICS link | V4: Microsoft Graph with OAuth device code flow | Publishing may be off in work tenants. |
| Apple iCloud | Public calendar webcal link | V4: CalDAV with an app-specific password | A public link is readable by anyone who has it. |
| Notion | Not available | V4: Notion API, a database with a date property shown as events | Read first. Writes are possible. |
| CalDAV (Nextcloud, Fastmail, others) | Their .ics export link | V4: CalDAV via the `caldav` Python library | |
| Any .ics URL (school, sports, holidays) | Share link | Read-only | |
| Any exported .ics file | File import | Read-only | A snapshot. Changes show only after importing a newer file. |
| LinkedIn | Not supported | Not planned | LinkedIn has no calendar API for personal events. |

## Proton

V1 offers three ways in. Sign-in is the only one that is live on the free plan.

**Share link (paid plans).** In Proton Calendar, open Settings, then Calendars, then the gear next to a calendar under My calendars. Under "Share with anyone", create a link with full view and copy it. On the free plan this screen asks you to upgrade. The link contains the key that decrypts the calendar, so Proton serves decrypted events to whoever holds it. Treat it as a password. If it leaks, delete the link in Proton and make a new one.

**Exported file (any plan).** Settings, then Import/export, then export a calendar. openCal imports the `.ics` file. It is a snapshot, and a newer export has to be imported to see changes.

**Sign-in (any plan, read and write).** Proton's web apps use a private API. openCal uses it to list calendars, read events and, for sources marked writable, write them back. This needs:
- SRP sign-in, plus 2FA when enabled
- unlocking the user's and the calendar's keys
- encrypting and signing each event the way Proton's clients do

Prior work to learn from, all unofficial:
- `protonlite` (Python, MIT)
- `proton-calendar-cli` (Python)
- `proton-cal` (Go)

Risks:
- The API is undocumented and can change without notice.
- Sign-in may trigger a CAPTCHA.
- Unofficial clients may go against Proton's terms.

So Proton sign-in is opt-in and labeled experimental, writing is off for each calendar until the admin turns it on, and everything must fail safe: if sign-in breaks, its calendars keep their last events and share links and imported files keep working.

openCal uses `bcrypt` and `pysequoia` for this (see [decisions.md](decisions.md)). The whole flow is tested against a fake Proton with real SRP maths and real keys, but Proton's private API is undocumented, so `make check-proton` against a real account is the check that counts. Known gaps:
- Proton signs the SRP modulus. openCal reads it without checking that signature yet, and relies on TLS.
- 2FA works with authenticator app codes, not security keys.
- Proton's human check is completed on Proton's own page (below).

**Human check.** Proton often asks unofficial apps to prove a person is signing in. It answers with code 9001, a verification token and the methods it accepts. openCal keeps the sign-in pending, with the password in memory for at most 5 minutes as for 2FA, and shows a link to `verify.proton.me` with that token. The person solves the CAPTCHA there in a browser, then taps "Done" in openCal. openCal runs the sign-in again and sends the token in the `x-pm-human-verification-token` and `x-pm-human-verification-token-type` headers. If Proton still wants the check, openCal keeps the same attempt so the person can solve it and tap "Done" again. openCal never solves or bypasses the CAPTCHA itself, and never logs the token. On the wall, Proton's page opens in a window on the device so the person can solve it there by touch, with the real domain shown in the window's bar and never the token. "Use my phone" shows the same link as a QR code instead. Whether Proton's page loads inside openCal (it may refuse to be framed) is checked when the screen is built. If it doesn't, the kiosk browser opens it on its own and returns to openCal after. `make check-proton` does the same: it prints the link and waits for Enter.

Checked against a real account on 2026-12-01: Proton accepts its original token once the CAPTCHA is solved, so "Done" is enough. openCal still accepts a pasted token in case Proton's page ever hands back a new one.

**Reading events.** openCal asks for events the way Proton's web client does: about 6 weeks per request, in four kinds (timed and all-day, inside the window and starting before it). A single request for the whole sync window was refused with code 2000. When Proton refuses a request, `make check-proton` prints which one and Proton's reason, with IDs masked.

**One occurrence of a repeating event.** Proton links a one-off change to its series and encrypts it with the series' session key. pysequoia can't reuse a session key, and Proton refuses an unlinked change with code 2001. So for now openCal refuses to edit or delete one occurrence on a Proton calendar, with a plain message and before anything is sent. Changing the whole series works.

Check this again before step 7b starts. Proton may ship CalDAV or a public API, which would replace the private API plan.

## Google

- V1: Calendar settings, then "Integrate calendar", then "Secret address in iCal format".
- V4: OAuth, starting with scope `calendar.readonly` and then `calendar.events` for writes. Check whether Google's device code flow allows calendar scopes. If it doesn't, sign in from the paired admin page.

## Microsoft

- V1: Outlook on the web, then Settings, Calendar, Shared calendars, Publish a calendar. Copy the ICS link.
- V4: Microsoft Graph with `Calendars.Read`, then `Calendars.ReadWrite`, using the device code flow.

## iCloud

- V1: in the Calendar app, share the calendar as a Public Calendar and copy the webcal link.
- V4: CalDAV at `caldav.icloud.com` with an app-specific password from appleid.apple.com.

## Notion

- V4: create an internal integration, share the database with it, and pick which date property and title property to use. Each row becomes an event. Read-only first.

## Adding a new service

Follow "Adding a calendar service" in [backend.md](backend.md), then add a row to the table above.
