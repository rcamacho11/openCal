# Plan

Each version ships on its own and is useful by itself. Dates will be set once the design is signed off.

## Status

| Item | State |
|---|---|
| Tech stack and hardware chosen | Done |
| Data model, UML, DFD and general flow diagrams | Done |
| Figma foundations: logo, colors, type, icons, symbols | In review |
| Project brief | Done |
| Figma screens | Next |
| Backend: sync, API, file import, Proton sign-in, reading and writing | Done. Checked against a real Proton account without 2FA. Changing one occurrence of a repeating Proton event isn't supported yet. |
| Frontend | Not started |
| Pi image and kiosk setup | Not started |

## Version 1: see and edit every calendar

Version 1 takes calendars three ways: share links, exported `.ics` files, and Proton sign-in for live reading and writing. Proton sign-in moved here from version 2 because share links need a paid Proton plan (see [decisions.md](decisions.md)).

1. **Design.** Build the screens in Figma one at a time, each reviewed: week, day by person, month, event details, the event editor with an on-screen keyboard, Proton sign-in, and people and calendars settings. Each comes in light and dark.
2. **Backend.** Bring the prototype in line with [database.md](database.md) and [api.md](api.md): people, accounts, sources, the share link provider, `.ics` file import, the Proton provider with SRP, 2FA, session refresh and write-back, encrypted secrets and sync logs.
3. **Frontend.** Svelte views that match Figma, with the theme switch, person filter and idle return to today.
4. **Device.** Install script, systemd units and Chromium kiosk under cage.
5. **Field test.** One real household for two weeks. Fix what breaks.
6. **Release 1.0.** Tag the release, publish an install guide, and choose the license.

The order of work, with branches, commits and checkpoints, is in [build-plan.md](build-plan.md).

Version 1 is done when every V1 requirement in [requirements.md](requirements.md) passes.

## Version 2: manage from other devices

- LAN admin page with device pairing (see [auth.md](auth.md)).

## Version 3: run the household

- Chores with person assignment and streaks.
- Shared lists.
- Meal plan.
- Photo frame when idle.

## Version 4: any calendar

- Google, Microsoft and iCloud sign-in with two-way sync.
- Notion database as a calendar.
- Generic CalDAV, such as Nextcloud and Fastmail.

## Not planned

- An openCal cloud service or accounts.
- Phone apps. A phone may use the LAN admin page in a browser.
