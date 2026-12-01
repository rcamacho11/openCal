# Requirements

IDs stay fixed so tests and issues can point at them. V1 to V4 mark the version that delivers each one.

## Functional

### Calendars and people

| ID | Requirement | Version |
|---|---|---|
| FR-1 | The admin can add a calendar by pasting a share link (https or webcal). | V1 |
| FR-2 | The admin can add, rename, recolor, reorder and remove people. | V1 |
| FR-3 | Each calendar is assigned to one person. Shared calendars go to a person such as "Family". | V1 |
| FR-4 | A person can have any number of calendars, from any service. | V1 |
| FR-5 | The admin can turn a calendar off without deleting it. | V1 |
| FR-6 | A calendar's color comes from its person unless the admin overrides it. | V1 |
| FR-7 | The admin can add a calendar by importing an exported `.ics` file. It is a snapshot and changes only when a newer file is imported. | V1 |

### Sync

| ID | Requirement | Version |
|---|---|---|
| FR-10 | Every enabled calendar syncs every 5 minutes by default. The interval can be set from 1 to 1440 minutes. | V1 |
| FR-11 | Repeating events, exceptions and moved instances display correctly. | V1 |
| FR-12 | Events from 90 days back to 400 days ahead are stored. | V1 |
| FR-13 | When a sync fails, the old events stay on screen and the calendar shows its last good sync time. | V1 |
| FR-14 | The admin can trigger a sync right away. | V1 |
| FR-15 | Events can be added, edited and deleted from the screen and are written back to the service. | V1 |
| FR-16 | Editing is off for each calendar until the admin turns it on. A failed write changes nothing and shows a plain message. | V1 |
| FR-17 | When a Proton sign-in stops working, its calendars keep their events and settings shows "Reconnect needed". | V1 |

### Screen

| ID | Requirement | Version |
|---|---|---|
| FR-20 | Day by person, week and month views. | V1 |
| FR-21 | A clock, today's date and sync status are always visible. | V1 |
| FR-22 | Tapping a person's bubble shows or hides their events. | V1 |
| FR-23 | Tapping an event shows its details: time, place, notes, person and calendar. | V1 |
| FR-24 | Swipe or arrows move between days, weeks and months, and "Today" jumps back. | V1 |
| FR-25 | After 2 minutes with no touch, the screen returns to today. | V1 |
| FR-26 | The theme can be Auto (light between sunrise and sunset), Light or Dark. | V1 |
| FR-27 | The week can start on Sunday or Monday. | V1 |
| FR-28 | Chores, lists and meal plans. | V3 |

### Accounts

| ID | Requirement | Version |
|---|---|---|
| FR-30 | Sign in to Proton on the device, on the free plan, to read and edit calendars live. | V1 |
| FR-31 | Sign in to Google, Microsoft and iCloud for two-way sync. | V4 |
| FR-32 | Read a Notion database with a date property as a calendar. | V4 |

## Non-functional

| ID | Requirement |
|---|---|
| NFR-1 | Runs on a Raspberry Pi 4 (2 GB) or newer, using under 300 MB of RAM for the server and browser together. |
| NFR-2 | The screen draws from saved data within 3 seconds of the browser starting, with or without internet. |
| NFR-3 | Text is readable from 2 meters: event titles at least 15 px and the clock at least 48 px on a 10 inch screen. |
| NFR-4 | Touch targets are at least 48 px. |
| NFR-5 | Text contrast meets WCAG AA in both themes. |
| NFR-6 | Secrets are encrypted at rest and never leave the server. See [security.md](security.md). |
| NFR-7 | The server listens only on localhost by default. |
| NFR-8 | It survives power loss with no corruption: SQLite in WAL mode, with writes in transactions. |
| NFR-9 | Development works on macOS and Linux without a Pi. |
| NFR-10 | Updates install with one command and can be rolled back. |
| NFR-11 | All UI text is English for V1. The text is kept in one place so it can be translated later. |
