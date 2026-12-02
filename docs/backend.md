# Backend

One Python process (FastAPI on Uvicorn) does three jobs: it serves the built frontend, answers the API, and runs the background sync loop.

## Modules (`backend/opencal/`)

| Module | Job |
|---|---|
| `config.py` | Settings read from environment variables: data dir, host, port, static dir. |
| `db.py` | Opens SQLite connections, applies the schema and migrations. |
| `secrets.py` | Encrypts and decrypts stored secrets. See [security.md](security.md). |
| `settings.py` | User settings (theme, location, refresh interval, week start), stored as JSON. |
| `providers/base.py` | The `CalendarProvider` interface: `fetch`, `create_event`, `update_event`, `delete_event`. |
| `providers/share_link.py` | Reads any .ics share link (Proton, Google, iCloud, Outlook, others). Read-only. |
| `providers/file_import.py` | Saves and reads imported .ics files. Read-only. |
| `providers/proton.py` | Proton calendars through the private API: list, read (decrypted into .ics), and write (encrypted and signed). Experimental. |
| `proton/srp.py` | Proton's SRP: bcrypt password hash and the client proof. |
| `proton/crypto.py` | OpenPGP through `pysequoia`: unlock keys, decrypt and encrypt event cards, detached signatures. |
| `proton/api.py` | HTTP calls to Proton's private API, session refresh on 401, and safe error messages. |
| `proton/signin.py` | Proton sign-in: SRP, 2FA, key unlock. Keeps the password only in memory, at most 5 minutes while waiting for a 2FA code. |
| `proton/calendar.py` | Calendar keys, reading events into .ics, and building encrypted, signed events. |
| `providers/registry.py` | Picks the provider for a source and decrypts its link, id or session. |
| `repo.py` | Reads and writes for every table. |
| `writes.py` | `WriteService`: checks a source is writable, calls its provider, then syncs that source. |
| `ics.py` | Parses .ics data and expands repeats into occurrences. |
| `sync.py` | The background loop: fetch, compare, parse, store, log. |
| `theme.py` | Works out light or dark from sunrise and sunset. |
| `api.py` | HTTP routes. See [api.md](api.md). |
| `main.py` | Builds the app and starts the sync loop. |

The database matches [database.md](database.md). The prototype's calendar routes and sync storage were removed with the old single-table model, and come back on the new tables in build plan steps 5 to 7.

## Sync

1. Every N minutes (setting `refresh_minutes`, default 5), or when woken by `POST /api/sync`:
2. For each enabled source, the provider fetches the raw data.
3. A hash of the data plus today's date and the time zone is compared with `sync_key`. If nothing changed, only `last_synced_at` is updated.
4. Otherwise the data is parsed and expanded for 90 days back to 400 days ahead, the source's events are replaced in one transaction, and `sync_version` goes up.
5. Every pass writes a `sync_run` row. Failures keep the old events and record a safe message.

The Proton provider returns its events as .ics data, so parsing and storage are the same for every source.

Error messages must never contain the URL or a token (see [security.md](security.md)). Providers raise `ProviderError`, whose message is picked from a fixed set and built only from a status code or an exception class name. httpx errors never escape a provider, because httpx puts the URL in its error text.

## Writes

1. `POST`, `PATCH` or `DELETE /api/events` calls `WriteService`.
2. If the source isn't writable, it stops with 403.
3. The provider sends the change to the service. Proton events are encrypted and signed first.
4. On success, that source syncs right away, and the screen updates from the new events. On failure, nothing changes locally and the API returns a plain message.

For Proton, an edit creates the new version first and then deletes the old one, so a failure never loses the event. Editing a whole repeating series this way drops its one-off changes. Editing or deleting one occurrence creates an exception for it (a cancelled one for a delete).

The sequence is page 8 of `diagrams/opencal.drawio`, and Proton sign-in is page 7.

## Search

`GET /api/events/search` goes to `search.py`. It reads the query as a day, a time or words, using the household's time zone, and looks only at the events sync already stored (`repo.search_rows`), so it never calls a calendar service and works offline. The query is never logged. The sequence is page 9 of `diagrams/opencal.drawio`.

## Running

```
make dev                       # uvicorn with --reload on 127.0.0.1:8000
make seed                      # reset .data/ to a demo household (python -m opencal.seed)
python -m opencal              # production entry point
make check-link                # fetch a real share link, print its event count and next 10 events
make check-proton              # sign in to Proton, list calendars, print the next 10 events, optionally add and delete a test event
```

`make check-link` asks for the link without echoing it and never prints or logs it. `make check-proton` asks for the password the same way, saves nothing, and signs out at the end.

### Demo data

`make seed` gives you something to look at without a Proton account. It wipes the dev database and imported files in `.data/`, then adds a "Demo household" with four people (Ana, Ben, Sam and Mia). Each person gets their own imported .ics calendar with events this week, repeating events and all-day events, built by `opencal/demo.py`. The files are saved and synced like any uploaded file, so `/api/events`, `/api/people` and `/api/sources` show them straight away. Nothing seeded is a real share link, token or password.

Run `make seed` again to reset to a clean state. `make dev` uses `.data/` too, so it shows the seeded data with no extra setup; restart it or wait for the next sync pass if it was already running. To seed somewhere else, set `OPENCAL_DATA_DIR`. Seeding refuses to run against the real data dir, `~/.local/share/opencal`.

Environment variables: `OPENCAL_DATA_DIR`, `OPENCAL_DB`, `OPENCAL_HOST` (default `127.0.0.1`), `OPENCAL_PORT` (default `8000`), `OPENCAL_STATIC_DIR`.

## Fixing a bug

Write a failing pytest in the test file for the module that broke, then fix it. The steps are in [testing.md](testing.md#bugs-test-first).

## Adding a calendar service

1. Write a provider that implements `CalendarProvider`.
2. Add its auth flow to [auth.md](auth.md) and its details to [integrations.md](integrations.md).
3. Register it under a new `provider` value in the `account` table.
4. Add tests with a recorded, scrubbed response.
