# Decisions

Newest first. Each entry gives the date, the decision and the reason. Add an entry when a choice would surprise a new contributor.

### 2026-12-01: The name is written openCal
Paths and packages stay lowercase (`opencal`).

### 2026-12-01: Figma through the Claude Script Runner
The design is built by scripts in `design/figma/` through the owner's local bridge, not a paid Figma connector. Diagrams stay in draw.io.

### 2026-12-01: Dark colors in a second variable collection
The Figma plan allows one variable mode, so dark values live in `openCal dark` under the same names as `openCal`.

### 2026-12-01: People own colors; calendars belong to people
This lets several accounts per person, and shared family calendars, show as one color. It follows how family wall calendars work.

### 2026-12-01: Version 1 is read-only through share links
Proton has no public API or CalDAV. Share links are supported and safe. Writing comes in V2 through Proton's private API, as an opt-in that fails safe.

### 2026-12-01: Python + FastAPI, Svelte, SQLite
Light on a Pi, easy to develop on a Mac, and Python has prior work on Proton writes. Go was ruled out by the owner. TypeScript on the server was ruled out for memory use and a lack of Proton libraries.

### 2026-12-01: Raspberry Pi 4/5 with Chromium kiosk under cage
ESP32 is too small for this UI. A web app in a kiosk browser avoids building native apps for each platform.

### 2026-12-01: Docker optional, no PWA for V1
Docker is heavy on a Pi. A PWA isn't needed while the wall device is the only screen.

### 2026-12-01: Design first
No code for a new feature until its design is approved: the Figma screen for UI, the draw.io diagrams (ERD, UML, DFD, general flow) for everything else.

### 2026-12-01: Test first for bugs
Every bug gets a failing test before the fix, placed with the code that broke. The test stays so the bug can't return.

### 2026-12-01: Avoid overused AI design patterns
Patterns like sparkle icons, cream backgrounds, eyebrows and fade-in sections are allowed once or twice on purpose, never by habit. The list is in ui-ux.md and on the Figma page.

### 2026-12-01: Remove the prototype calendar routes with the old schema
The prototype's `/api/calendars`, `/api/events`, sync storage and `python -m opencal.demo` used the single `calendars` table. Porting them would mean storing share links before encryption exists (step 2), so they were removed in step 1 and come back on the new tables in steps 5 to 7.
