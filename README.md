<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/logo-dark.svg">
  <img src="docs/assets/readme/logo-light.svg" alt="openCal logo" width="96">
</picture>

# openCal

**A free, open source wall calendar for families and small teams.**<br>
Everyone's calendars on one touchscreen, starting with Proton Calendar.

![Status: in development](https://img.shields.io/badge/status-in%20development-2F6FEB)
![Python 3.11+](https://img.shields.io/badge/python-3.11%2B-3776AB?logo=python&logoColor=white)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![Svelte 5](https://img.shields.io/badge/Svelte%205-FF3E00?logo=svelte&logoColor=white)
![Raspberry Pi](https://img.shields.io/badge/Raspberry%20Pi-4%20%7C%205-C51A4A?logo=raspberrypi&logoColor=white)
![No subscription](https://img.shields.io/badge/subscription-none-3A8F36)
![License: GPL-3.0](https://img.shields.io/badge/license-GPL--3.0-5B6270)

**[Download openCal](https://github.com/rcamacho11/openCal/releases/latest)** for Mac, Windows or Linux


[Install](#install) · [Why](#why-opencal) · [Roadmap](#roadmap) · [How it works](#how-it-works) · [Design](#design) · [Quick start](#quick-start) · [Docs](docs/README.md) · [Contributing](#contributing)

</div>

---

## Why openCal

Families keep plans in many places: a personal Proton calendar, a work Google calendar, a school feed, a sports team link. Nobody sees the whole week at once.

Smart wall calendars solve this, but they charge a monthly fee, lock you into their cloud, and don't support Proton, which has no public calendar API. openCal does the same job on a Raspberry Pi and a touchscreen, with open code and no account of its own.

| | |
|---|---|
| **Product** | Touchscreen wall calendar |
| **First service** | Proton Calendar: sign in to read and edit on any plan, or use a share link or an exported file |
| **Hardware** | Raspberry Pi 4 or 5 with a 10 inch touchscreen |
| **Cost** | Free. No subscription, no openCal cloud. |
| **Privacy** | Calendar data stays between the device and your calendar service |

## Who it's for

Families, roommates and small teams who share a space and want one view of everyone's plans. One admin adds people and pastes calendar links. Everyone else just glances at the wall.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/household-dark.svg">
    <img src="docs/assets/readme/household-light.svg" alt="Example household: Alex, Jordan, Maya, Leo and Family, each with their own color" width="480">
  </picture>
</p>

**People, not accounts.** Each person gets a color. Jordan's Proton, Google work and book club calendars all show in purple. Shared calendars sit under Family.

## Features

Version 1 puts a working calendar on the wall:

- **Every calendar in one place.** Sign in to Proton, paste share links from Google, iCloud, Outlook or any `.ics` feed, or import a calendar file.
- **Edit from the wall.** Add, move and delete Proton events on the touchscreen, for the calendars you allow.
- **Day by person, week and month views**, readable from across the room.
- **Tap a person** to show or hide their events.
- **Repeating events done right**, including exceptions and moved instances.
- **Auto light and dark**, following sunrise and sunset where you live.
- **Works offline.** The screen draws from saved events and shows when it last synced.
- **Returns to today** after two minutes with no touch.

## Roadmap

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/readme/roadmap-dark.svg">
  <img src="docs/assets/readme/roadmap-light.svg" alt="Roadmap: version 1 see and edit every calendar, version 2 admin from a phone, version 3 run the household, version 4 any calendar" width="100%">
</picture>

Each version ships on its own and is useful by itself. The full roadmap is in [docs/plan.md](docs/plan.md), and the step by step build order for version 1 is in [docs/build-plan.md](docs/build-plan.md).

| Done | In review | Next |
|---|---|---|
| Tech stack, data model, diagrams, backend (sync, API, file import, Proton sign-in) | Logo, colors, icons and symbols in Figma | Check Proton sign-in on a real account, then screens in Figma |

## How it works

The device runs one small Python server and one web page in a full screen browser. The server fetches each calendar every few minutes, saves the events, and hands the screen only what it needs to draw.

<p align="center">
  <img src="docs/diagrams/export/page-6.png" alt="General flow from power on to the wall: show saved events, sync each calendar, refresh the screen, pick light or dark" width="760">
</p>

<details>
<summary><b>More diagrams</b>: data flow, classes, sync sequence and data model</summary>

<br>

**Data flow, level 0.** openCal between the household and the calendar services.

<img src="docs/diagrams/export/page-4.png" alt="Context data flow diagram">

**Data flow, level 1.** Five processes and three data stores inside the device.

<img src="docs/diagrams/export/page-5.png" alt="Level 1 data flow diagram">

**Classes.** Every calendar service plugs in behind one `CalendarProvider` interface.

<img src="docs/diagrams/export/page-2.png" alt="UML class diagram">

**Sync sequence.** One pass of the background sync.

<img src="docs/diagrams/export/page-3.png" alt="UML sequence diagram of a sync">

**Data model.** People own colors, calendars belong to people.

<img src="docs/diagrams/export/page-1.png" alt="Entity relationship diagram">

The source for every diagram is [docs/diagrams/opencal.drawio](docs/diagrams/opencal.drawio).

</details>

### Privacy by design

Share links and Proton sessions work like passwords. They stay on the device, are encrypted at rest, and are never sent to the browser, shown on screen or written to logs. Your Proton password is used once to sign in and never stored. The server listens only on the device itself. See [docs/security.md](docs/security.md).

## Design

Every screen is designed in Figma, in light and dark, before any code is written. The rules: glanceable first, calm by default, touch only, and the same layout day and night.

<p align="center">
  <img src="design/figma/out/person-colors.png" alt="Eight person colors, each with a dot and a tint, in light and dark" width="760">
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="design/figma/out/icons-dark.png">
    <img src="design/figma/out/icons-light.png" alt="openCal icon set" width="760">
  </picture>
</p>

<details>
<summary><b>More foundations</b>: theme colors, type and shape</summary>

<br>

<img src="design/figma/out/theme-colors.png" alt="Theme colors for light and dark">

<img src="design/figma/out/type-and-shape.png" alt="Type scale in Nunito, and corner radii">

</details>

Colors, type, icons and component rules are in [docs/ui-ux.md](docs/ui-ux.md).

## Tech stack

| Layer | Choice |
|---|---|
| Server | Python 3.11+, FastAPI, Uvicorn |
| Storage | SQLite in WAL mode |
| Calendar parsing | `icalendar`, `recurring-ical-events` |
| Sun times | `astral`, worked out on the device |
| Secrets | `cryptography` (Fernet) |
| Screen | Svelte 5 + Vite, in Chromium kiosk mode under `cage` |
| Device | Raspberry Pi OS Lite (64-bit), systemd |

Docker is optional, never required. The reasons for each choice are in [docs/tech-stack.md](docs/tech-stack.md).

## Install

1. Download the installer for your computer from the [latest release](https://github.com/rcamacho11/openCal/releases/latest).
2. Open it, put in an SD card, and follow the screens. It can set up your Wi-Fi and calendars too.
3. Put the card in your Raspberry Pi and turn it on.

The installer isn't signed yet, so the first time a Mac or Windows asks you to allow it. The steps, with what to click, are in [docs/install.md](docs/install.md).

## Quick start (developers)

openCal is in active development. The backend runs on macOS or Linux today, and the screen comes next.

```bash
git clone <this repo> opencal && cd opencal
make setup     # creates .venv and installs the backend
make test      # runs the test suite
make dev       # backend on http://127.0.0.1:8000
```

Open http://127.0.0.1:8000/docs to try the API. Requires Python 3.11 or newer. If your default `python3` is older, run `make setup PYTHON=python3.12`.

## Project layout

```
backend/      Python server (FastAPI), tests in backend/tests
frontend/     Svelte app (Vite), tests next to the code
deploy/pi/    Raspberry Pi install and kiosk setup (coming in step 22)
design/figma/ Scripts that build the Figma file, PNG exports in out/
docs/         Product and engineering docs, start at docs/README.md
```

## Contributing

openCal is built in small, tested steps. Before you start:

1. Read [docs/repository.md](docs/repository.md) for how issues, branches, commits and pull requests are named.
2. New features are designed first: UI in Figma, everything else in the draw.io diagrams.
3. Bugs get a failing test before the fix. See [docs/testing.md](docs/testing.md).

## License

openCal is free software under the [GNU General Public License v3.0](LICENSE). You can use, change and share it, and if you share a changed version, you share its source too.
