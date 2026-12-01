# Backend

One Python process (FastAPI on Uvicorn) does three jobs: it serves the built frontend, answers the API, and runs the background sync loop.

## Modules (`backend/opencal/`)

| Module | Job |
|---|---|
| `config.py` | Settings read from environment variables: data dir, host, port, static dir. |
| `db.py` | Opens SQLite connections, applies the schema and migrations. |
| `secrets.py` | Encrypts and decrypts stored secrets. See [security.md](security.md). |
| `settings.py` | User settings (theme, location, refresh interval, week start), stored as JSON. |
| `providers/base.py` | The `CalendarProvider` interface: `fetch`, and later `create_event`, `update_event`, `delete_event`. |
| `providers/share_link.py` | Reads any .ics share link (Proton, Google, iCloud, Outlook, others). Read-only. |
| `providers/proton.py` | V2. Proton sign-in and writes. |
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

Error messages must never contain the URL or a token (see [security.md](security.md)). Providers raise `ProviderError`, whose message is picked from a fixed set and built only from a status code or an exception class name. httpx errors never escape a provider, because httpx puts the URL in its error text.

## Running

```
make dev                       # uvicorn with --reload on 127.0.0.1:8000
python -m opencal              # production entry point
make check-link                # fetch a real share link, print its event count and next 10 events
```

`make check-link` asks for the link without echoing it and never prints or logs it.

Environment variables: `OPENCAL_DATA_DIR`, `OPENCAL_DB`, `OPENCAL_HOST` (default `127.0.0.1`), `OPENCAL_PORT` (default `8000`), `OPENCAL_STATIC_DIR`.

## Fixing a bug

Write a failing pytest in the test file for the module that broke, then fix it. The steps are in [testing.md](testing.md#bugs-test-first).

## Adding a calendar service

1. Write a provider that implements `CalendarProvider`.
2. Add its auth flow to [auth.md](auth.md) and its details to [integrations.md](integrations.md).
3. Register it under a new `provider` value in the `account` table.
4. Add tests with a recorded, scrubbed response.
