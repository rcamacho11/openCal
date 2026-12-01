# Integrations

What each service offers, what openCal uses, and when. "Share link" means a secret .ics URL that anyone holding it can read.

| Service | V1: read | Later: read and write | Notes |
|---|---|---|---|
| Proton Calendar | Share link | V2: private API with SRP sign-in | No public API and no CalDAV. |
| Google Calendar | Secret iCal address | V4: Google Calendar API with OAuth | Workspace admins can turn off secret addresses. |
| Microsoft Outlook / 365 | Published calendar ICS link | V4: Microsoft Graph with OAuth device code flow | Publishing may be off in work tenants. |
| Apple iCloud | Public calendar webcal link | V4: CalDAV with an app-specific password | A public link is readable by anyone who has it. |
| Notion | Not available | V4: Notion API, a database with a date property shown as events | Read first. Writes are possible. |
| CalDAV (Nextcloud, Fastmail, others) | Their .ics export link | V4: CalDAV via the `caldav` Python library | |
| Any .ics URL (school, sports, holidays) | Share link | Read-only | |
| LinkedIn | Not supported | Not planned | LinkedIn has no calendar API for personal events. |

## Proton

**V1.** In Proton Calendar, open Settings, then Calendars, choose a calendar, then Share, then "Share with anyone". Choose full view and copy the link. The link contains the key that decrypts the calendar, so Proton serves decrypted events to whoever holds it. Treat it as a password. If it leaks, delete the link in Proton and make a new one.

**V2.** Proton's web apps use a private API. Writing needs:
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

So Proton writing is opt-in, labeled experimental, and must fail safe: if it breaks, the share link keeps the calendar visible.

Check this again before V2 starts. Proton may ship CalDAV or a public API, which would replace the private API plan.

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
