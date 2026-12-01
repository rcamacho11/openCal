# Build plan (version 1)

How we build version 1, in order. It turns the roadmap in [plan.md](plan.md) into work we can test as we go.

## How it works

- **A step is an issue and a branch.** Each step starts with an issue, then a branch named `<issue>_<area>_<words>`, cut from `main`. It merges back through a pull request only when its checkpoint passes. The names below, such as `backend/database`, give the area and words; the issue number is added when the issue is opened.
- **A sub-step is a commit**, written `<type>: <short description>`. Each commit is small and leaves `make test` green.
- **Every step ends with a checkpoint.** The checkpoint says exactly how to see that the step works: which tests pass and what to try by hand. It becomes the Test checklist in the pull request.
- **Design gates.** A frontend step starts only after its Figma screen is approved (see [ui-ux.md](ui-ux.md#how-we-build)).
- **Bugs** found along the way get their own issue and branch, with a failing test first (see [testing.md](testing.md#bugs-test-first)).

The formats for issues, branches, commits and pull requests are in [repository.md](repository.md).

## Phase A: foundation

### Step 0. `setup/repo`

The project is not under git yet. The existing prototype goes in as the first commit on `main`, then this branch adds the tooling.

| # | Commit |
|---|---|
| 0.1 | `git init`, `.gitignore`, and the current docs, design scripts and prototype as they are (on `main`) |
| 0.2 | `Makefile` with `setup`, `dev` and `test` |
| 0.3 | `backend/tests/` with `conftest.py` (temp data dir per test) and one smoke test that the app starts |
| 0.4 | Add `cryptography` and dev tools (`pytest`, `respx`) to `pyproject.toml` |

**Checkpoint:** on a clean clone, `make setup && make test` passes, and `make dev` serves `http://127.0.0.1:8000/docs`.

## Phase B: backend

The data model and flows are already designed in the ERD, UML and DFD diagrams, so backend work can start now, alongside the Figma screens.

### Step 1. `backend/database`

| # | Commit |
|---|---|
| 1.1 | Migration runner using `PRAGMA user_version`, with numbered SQL files in `opencal/migrations/` |
| 1.2 | `001_initial.sql`: `household`, `person`, `account`, `calendar_source`, `event`, `sync_run`, `setting` from [database.md](database.md) |
| 1.3 | WAL mode, foreign keys on, and a transaction helper in `db.py` |
| 1.4 | Remove the old single-table calendar model from the prototype |
| 1.5 | `test_db.py`: fresh database has every table and index, migrations are safe to run twice, deleting a source cascades to its events, WAL is on |

**Checkpoint:** `make test` passes. `sqlite3 opencal.db .schema` matches [database.md](database.md).

### Step 2. `backend/secrets`

| # | Commit |
|---|---|
| 2.1 | `secrets.py`: create the key file with mode `0600` on first run, encrypt and decrypt with Fernet |
| 2.2 | `test_secrets.py`: round trip, key file permissions, a wrong key fails cleanly |

**Checkpoint:** `make test` passes. The key file in the data dir shows `-rw-------`.

### Step 3. `backend/ics`

| # | Commit |
|---|---|
| 3.1 | Scrubbed `.ics` fixtures in `backend/tests/fixtures/` |
| 3.2 | Parse and expand from 90 days back to 400 days ahead (FR-12) |
| 3.3 | Repeats, EXDATE and moved instances (FR-11) |
| 3.4 | All-day ranges with an exclusive end, floating times, time zones across DST |
| 3.5 | Skip cancelled events, a missing title becomes "Busy", garbage raises a parse error |

Each commit adds its tests in `test_ics.py` with it.

**Checkpoint:** every `ics.py` case in [testing.md](testing.md) passes. A script prints the next 10 events from a real calendar file you choose, and they match Proton.

### Step 4. `backend/providers`

| # | Commit |
|---|---|
| 4.1 | `providers/base.py`: the `CalendarProvider` interface |
| 4.2 | `providers/share_link.py`: https and webcal links, timeouts, a size limit |
| 4.3 | Errors are safe messages that never contain the URL |
| 4.4 | `test_share_link.py` with mocked HTTP: success, 404, timeout, too large, and a check that no message contains the link |

**Checkpoint:** `make test` passes. A one-off command fetches your real Proton share link and prints the event count, without the link appearing in any output or log.

### Step 5. `backend/sync`

| # | Commit |
|---|---|
| 5.1 | Sync one source: fetch, hash, skip if unchanged, else replace its events in one transaction |
| 5.2 | Write a `sync_run` row each pass and keep the last 200 per source |
| 5.3 | A failure keeps the old events and sets `last_error` (FR-13) |
| 5.4 | Background loop on `refresh_minutes`, from 1 to 1440 (FR-10), and a wake signal for sync now (FR-14) |
| 5.5 | `test_sync.py`: every `sync.py` case in [testing.md](testing.md) |

**Checkpoint:** `make test` passes. With `make dev` running and a real source added by script, events appear in the database within one interval, and turning Wi-Fi off leaves them in place with a failed run logged.

### Step 6. `backend/api-screen`

| # | Commit |
|---|---|
| 6.1 | `GET /api/status` |
| 6.2 | `GET /api/theme` with `theme.py` tests: before sunrise, day, after sunset, no location, polar day and night (FR-26) |
| 6.3 | `GET /api/events` with the 62 day limit |
| 6.4 | `GET /api/people` and `PATCH /api/people/{id}` |
| 6.5 | `test_api.py` for these routes |

**Checkpoint:** `make test` passes. In `/docs`, each route returns the shape in [api.md](api.md), and a 63 day range returns 400.

### Step 7. `backend/api-admin`

| # | Commit |
|---|---|
| 7.1 | People: add, edit, remove, reorder (FR-2) |
| 7.2 | Sources: add by share link, assign to a person, rename, recolor, turn off, remove (FR-1, FR-3 to FR-6) |
| 7.3 | `POST /api/sync` and `GET /api/sync/runs` |
| 7.4 | `GET` and `PUT /api/settings`, validated |
| 7.5 | Tests, including one that scans every response for the share link and fails if it is found |

**Checkpoint:** `make test` passes. Using only `/docs`, you add two people, paste a real Proton link for each, sync, and see their events from `/api/events`. This is the end-to-end backend check.

## Phase C: design

Done in Figma through the Script Runner bridge, one screen at a time, light and dark. Each screen is a branch so its script and PNG exports are versioned.

| Step | Branch | Screen |
|---|---|---|
| 8 | `design/week` | Week view, with the header (clock, date, sync status) and people bar |
| 9 | `design/day` | Day by person |
| 10 | `design/month` | Month |
| 11 | `design/event-details` | Event details sheet |
| 12 | `design/settings` | People and calendars, and display settings |

Commits per step: the script in `design/figma/`, then the PNG exports in `design/figma/out/`.

**Checkpoint for each:** you review the frames in Figma and approve. The matching frontend step can start once its screen is approved.

## Phase D: frontend

### Step 13. `frontend/scaffold`

| # | Commit |
|---|---|
| 13.1 | Svelte 5 + Vite, `/api` proxied to `:8000` in dev |
| 13.2 | `tokens.css` from the Figma variables, light and dark, and Nunito bundled |
| 13.3 | Vitest set up, `make test` runs pytest and Vitest |
| 13.4 | `make build` writes into `backend/opencal/static` |

**Checkpoint:** `make dev` shows an empty themed page on `:5173`. After `make build`, the same page loads from `:8000` with the network off.

### Step 14. `frontend/dates`

| # | Commit |
|---|---|
| 14.1 | `lib/dates.js`: week start Sunday or Monday (FR-27), ranges, the 6 week month grid |
| 14.2 | Which events land on which day, all-day edges, events across midnight |
| 14.3 | Vitest for each |

**Checkpoint:** `make test` passes.

### Step 15. `frontend/shell` (needs step 8)

| # | Commit |
|---|---|
| 15.1 | `lib/api.js` and polling of status and theme |
| 15.2 | Header: clock, today's date, sync status, "Offline" (FR-21) |
| 15.3 | Theme switch with the 1.5 second fade |

**Checkpoint:** at 1280 × 800 the header matches the Figma export in both themes. Stopping the backend shows "Offline" within 30 seconds.

### Steps 16 to 21

| Step | Branch | Needs | Commits | Checkpoint |
|---|---|---|---|---|
| 16 | `frontend/week-view` | 8 | Grid, event cards, arrows and swipe, "Today" (FR-20, FR-24) | Real events match Proton for this week and next |
| 17 | `frontend/people-filter` | 8 | People bar, tap to hide, saved on the server (FR-22) | Hide a person, reload, still hidden |
| 18 | `frontend/day-view` | 9 | Columns by person, view switch | Matches Figma, same events as week view |
| 19 | `frontend/month-view` | 10 | 6 week grid, overflow per day | Matches Figma, a long month and a February look right |
| 20 | `frontend/event-details` | 11 | Sheet with time, place, notes, person, calendar (FR-23) | Tap opens and closes it, notes show as text not HTML |
| 21 | `frontend/idle-and-settings` | 12 | Idle return to today (FR-25), people and calendars settings, display settings | Leave it 2 minutes and it returns to today. Add a link from the screen and it syncs. |

Each view branch also passes the visual check against Figma in both themes before merging.

## Phase E: device

### Step 22. `deploy/pi`

| # | Commit |
|---|---|
| 22.1 | `deploy/pi/install.sh`: packages, venv, data dir, key |
| 22.2 | `opencal.service` and `opencal-kiosk.service` (cage and Chromium) |
| 22.3 | `make deploy PI=user@host`, keeping the previous release |
| 22.4 | `rollback.sh` |

**Checkpoint:** the device checklist in [testing.md](testing.md#on-the-device) passes on a real Pi: cold boot under 60 seconds, offline, power pull, 24 hours under the memory limit, theme at sunset.

## Phase F: release

### Step 23. `release/field-test`

Two weeks in one real household. Each problem found becomes a `fix/<name>` branch with a failing test first.

**Checkpoint:** two weeks with no open bugs that affect what the screen shows.

### Step 24. `release/1.0`

| # | Commit |
|---|---|
| 24.1 | License chosen and added, logged in [decisions.md](decisions.md) |
| 24.2 | Install guide |
| 24.3 | Pin versions and tag `v1.0.0` |

**Checkpoint:** every V1 requirement in [requirements.md](requirements.md) has a passing test or device check.
