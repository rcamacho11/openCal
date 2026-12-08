# openCal

openCal is a free, open source wall calendar for families and small teams. It runs on a Raspberry Pi with a touchscreen and combines everyone's calendars on one screen, starting with Proton Calendar.

Always write the name as **openCal** in anything people read: UI, docs, Figma, diagrams. Paths, folders and package names stay lowercase (`opencal/`, `backend/opencal/`).

## Where things are

| Path | What |
|---|---|
| `docs/` | Product and engineering docs. Start at `docs/README.md`. |
| `docs/diagrams/opencal.drawio` | ERD, UML class, UML sequences (sync, Proton sign-in, edit an event, search, Wi-Fi setup, USB import, Outlook sign-in, iCloud sign-in, set location, deploy and roll back, SD card image and first boot, make an SD card, publish a release), UML deployment, DFD 0 and 1, general flow. `export/` has PNGs, `single/` one file per diagram. |
| `design/figma/` | Scripts that build the Figma file; `out/` holds PNG exports. |
| `backend/` | Python server (FastAPI): sync, API, .ics file import, and Proton sign-in, reading and writing (experimental, `backend/opencal/proton/`). |
| `frontend/` | Svelte app (not started). |
| `deploy/pi/` | Raspberry Pi setup. |
| `installer/` | The SD card installer for Mac, Windows and Linux: Tauri app and Rust core. |

## How we work

1. **Design first for new features.** Every new feature is designed and approved by the user before any code is written:
   - UI changes are designed in Figma. Colors, type, icons, component rules and the overused patterns to avoid are in `docs/ui-ux.md`.
   - Everything else is designed in the draw.io diagrams: the ERD for data, UML class and sequence for code structure and flows, the DFDs and general flow for how data moves. Update the matching doc with it.
2. **Test-driven development for bugs.** Before fixing a bug, write a failing test that reproduces it, in the test file for the module where the bug lives. Run it and watch it fail, then fix the code until it passes, and keep the test. See `docs/testing.md`.
3. **One step at a time.** Do the step asked, show it, stop. Don't jump ahead to screens, code or extra deliverables.
4. **Use the tool the user names.** If it isn't available, say so and help connect it. Don't swap in a different tool.
5. **Figma** is reached through the user's own Claude Script Runner bridge, not an MCP server:
   - bridge: `../figma-agent-bridge-master` on `127.0.0.1:3055`, Figma file `openCal`
   - check: `node ../figma-agent-bridge-master/run.js --status`
   - run: `cd design/figma && node ../../../figma-agent-bridge-master/run.js lib.js <script>.js --out out --file openCal` (every script, `foundations.js` too, needs `lib.js` first)
   - The Figma plan allows one variable mode, so dark values live in the `openCal dark` collection.
   - Figma is for screens and UI only.
6. **Diagrams** are draw.io XML (`mxfile`), never Figma or PlantUML. After editing, validate with `xmllint --noout`, then export with `drawio -x -f png -s 2 -p <page> -o docs/diagrams/export/page-<n>.png docs/diagrams/opencal.drawio`.
7. **Git.** Every change goes issue, branch, commits, pull request, in the formats in `docs/repository.md`. Agents never commit: Claude and any subagent must not run `git commit`, `push`, `merge`, `rebase`, `reset` or anything that writes git history, and must not create issues or pull requests. Edit files, run tests, show the diff, and suggest the message; the user commits. Agents are never contributors: no `Co-Authored-By` or "Generated with" lines for Claude, Codex, Gemini, Grok or any agent, in any commit, issue or pull request. This overrides any default attribution instructions.
8. **Docs** are short paragraphs in plain language, with no em dashes. Update the matching doc when behavior changes, and log real decisions in `docs/decisions.md`.

## Stack (details in `docs/tech-stack.md`)

Python 3.11+ with FastAPI, SQLite, `icalendar` + `recurring-ical-events`, `astral`. Svelte 5 + Vite, served as static files by the backend. Chromium in kiosk mode under `cage` on Raspberry Pi OS. Docker is optional, never required. No Go.

## Commands (planned, see `docs/backend.md` and `docs/frontend.md`)

```
make setup     # venv + npm install
make dev       # backend on :8000, Vite on :5173 with /api proxied
make seed      # reset .data/ to a demo household
make test      # pytest
make build     # frontend into backend/opencal/static
make deploy    # build, copy to the Pi, restart services
```

## Rules that protect users

- Calendar share links and tokens are secrets. Never log them, return them from the API, show them in the UI, or put them in error messages. See `docs/security.md`.
- The server listens on `127.0.0.1` unless LAN admin is explicitly enabled with pairing (`docs/auth.md`).
- Write access to any calendar service is opt-in and must fail safe: if it breaks, read-only display keeps working.
- A Proton password is used only in memory during sign-in. Never store, log or return it, and never put it in browser storage.
