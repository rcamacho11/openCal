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
| `providers/outlook.py` | Outlook calendars through Microsoft Graph: list, read (`calendarView` turned into .ics) and write. Each occurrence of a repeating event gets the series id as its UID and a RECURRENCE-ID, so one occurrence or the whole series can be changed. |
| `providers/icloud.py` | iCloud calendars over CalDAV with an app-specific password: sign in (principal and calendar home), list, read (calendar-query REPORT) and write (PUT and DELETE with the ETag). No CalDAV library, only `httpx`. |
| `microsoft.py` | Outlook sign-in with Microsoft's device code flow, and the tokens. Asks Microsoft's token endpoint in the background until the person signs in on a phone. Keeps the device code only in memory, at most 15 minutes. Refreshes tokens and saves the new refresh token each time. |
| `providers/registry.py` | Picks the provider for a source or a signed-in account, decrypts its link, id, session or tokens, and hands back a refreshed sign-in to save. |
| `repo.py` | Reads and writes for every table. |
| `writes.py` | `WriteService`: checks a source is writable, calls its provider, then syncs that source. |
| `ics.py` | Parses .ics data and expands repeats into occurrences. |
| `sync.py` | The background loop: fetch, compare, parse, store, log. |
| `theme.py` | Works out light or dark from sunrise and sunset. |
| `network.py` | `NetworkService`: Wi-Fi through NetworkManager's `nmcli`, whether the clock is set, and the system time zone (`timedatectl`). |
| `places.py` | `PlaceService`: town search on the list in `data/cities.tsv`, the nearest town, and the Set automatically lookup. `LocationService`: saves a location with its time zone, sets the Pi's time zone, and checks again while Set automatically is on. |
| `usb.py` | `UsbFiles`: finds `.ics` files on USB sticks mounted read-only under `/media/opencal`. |
| `setup_file.py` | The installer's setup file: checks it, exports the sign-ins from the sign-in helper, imports them on the wall (encrypted) and wipes the file. |
| `firstboot.py` | Run as root by `opencal-setup.service` on first boot: saves the Wi-Fi for NetworkManager and hands the rest to the server. |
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

## Wi-Fi

`network.py` runs `nmcli` and `timedatectl` with `asyncio.create_subprocess_exec`, never through a shell, with `LC_ALL=C` so their output reads the same everywhere, and a 45 second limit. It reads `nmcli`'s terse output (`-t`), where `:` inside a value is written `\:`.

- **Status** comes from `nmcli device status` (is a cable or Wi-Fi connected, and which network), `nmcli networking connectivity check` (`full` means the internet works) and `timedatectl show -p NTPSynchronized`.
- **Scan** first reads `nmcli radio wifi`. If NetworkManager's Wi-Fi is off, as on a fresh Raspberry Pi OS with no Wi-Fi country, it runs `nmcli radio wifi on` and looks again every 2 seconds, up to 5 times, while the list is empty. If it can't switch the radio on, the scan answers 503 and says so. Then `nmcli device wifi list --rescan yes`, or `--rescan no` for NetworkManager's last scan when it won't scan again just now. Rows with the same name keep the strongest. Signal 0 to 100 becomes 1 to 4 bars.
- **Connect** is `nmcli --ask device wifi connect <ssid>`, with the password written to `nmcli`'s stdin, so it never shows in the process list. If the password is refused, the profile `nmcli` half made is deleted, so the wall doesn't keep trying the wrong one. Only one connect or forget runs at a time.
- **Forget** deletes the connection profile in use with `nmcli connection delete`.

`nmcli`'s own error text is never passed on, since it can quote what was sent. Errors are picked from a fixed set by exit code. Without `nmcli` (a dev machine), `wifi` is false and the Wi-Fi routes return 503. `OPENCAL_NMCLI` can point at another `nmcli`. The tests hand `NetworkService` a fake command runner instead, so they never touch a real network. The sequence is page 10 of `diagrams/opencal.drawio`.

## USB sticks

On the Pi, a udev rule from `deploy/pi/` mounts each USB stick partition read-only with `nosuid,nodev,noexec` under `/media/opencal/<name>`. `usb.py` looks there (`OPENCAL_USB_DIR` changes the folder, which is how to try it on a dev machine) for `.ics` files at most 3 folders deep, skipping hidden folders and never following links, and lists at most 50. Each file's `id` is the first 16 hex characters of a SHA-256 of its path, so the screen never sends a path. Reading finds the file by its `id` again, and refuses anything over 10 MB. The preview counts `VEVENT`s and finds the first and last start day. Importing saves a copy exactly as a sent file does, and the stick is never written to. The sequence is page 11 of `diagrams/opencal.drawio`.

## Location

The location gives the time zone, and sunrise and sunset for the Auto theme. `places.py` reads `data/cities.tsv` once, on first use: GeoNames cities15000, about 34,000 towns with their region, country, coordinates and time zone. `backend/scripts/build_cities.py` builds it from the GeoNames downloads named in the script. Search matches the start of a town's name, then the start of a later word, biggest towns first, ignoring case and accents. Text after a comma narrows by region or country ("portland, maine"). It never leaves the device.

Picking a town saves latitude, longitude, time zone and `place_id` in one transaction, then runs `timedatectl set-timezone` so the Pi's clock agrees. A polkit rule from `deploy/pi/` allows that one action. If it fails, or on a dev machine without `timedatectl`, the saved `timezone` still drives the clock and events. Typed latitude and longitude save only those two, clear `place_id`, keep the time zone, and turn Set automatically off.

Set automatically (`location_auto`) is the one outside call. It asks `https://ipapi.co/json/` with its own HTTP client, a 5 second timeout, a plain `opencal` User-Agent and no cookies kept between calls. Only latitude and longitude are read from the answer, and the nearest town within 100 km is picked from the list. The address and the answer are never logged or stored. First run calls it when the wall is online. While it is on, a background task checks at start up and then every hour, or after 5 minutes when a check didn't work (offline, or no answer). It moves the location only when the new town is more than 50 km from the saved one, and otherwise only notes `location_checked_at`. The sequence is page 14 of `diagrams/opencal.drawio`.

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

Environment variables: `OPENCAL_DATA_DIR`, `OPENCAL_DB`, `OPENCAL_HOST` (default `127.0.0.1`), `OPENCAL_PORT` (default `8000`), `OPENCAL_STATIC_DIR`, and `OPENCAL_MICROSOFT_CLIENT_ID`, openCal's public app id at Microsoft (a "mobile and desktop" app with public client flows on, no client secret). Without it, Outlook sign-in answers 503 and says it isn't set up.

## Fixing a bug

Write a failing pytest in the test file for the module that broke, then fix it. The steps are in [testing.md](testing.md#bugs-test-first).

## Adding a calendar service

1. Write a provider that implements `CalendarProvider`.
2. Add its auth flow to [auth.md](auth.md) and its details to [integrations.md](integrations.md).
3. Register it under a new `provider` value in the `account` table.
4. Add tests with a recorded, scrubbed response.
