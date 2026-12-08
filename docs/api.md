# API

JSON over HTTP, all under `/api`. FastAPI serves interactive docs at `/docs` in development. Only the server and the screen on the same device use it unless LAN admin is enabled (see [auth.md](auth.md)).

Times: timed values are UTC ISO 8601 (`2026-12-01T17:30:00Z`). All-day values are dates (`2026-12-01`), with an exclusive end.

## Screen

| Method | Path | Returns |
|---|---|---|
| GET | `/api/status` | `{sync_version, syncing, last_sync}`. Polled every 30 seconds. |
| GET | `/api/theme` | `{mode, effective, next_change, sunrise, sunset}` |
| GET | `/api/events?start=&end=` | Events in the range, at most 62 days. Each has `id, source_id, person_id, color, tint, title, location, description, all_day, start, end, repeating, writable`. `color` and `tint` are the person color key (or the calendar's override), which the screen maps to the dot and tint values. |
| GET | `/api/events/search?q=` | `{day, span, events}` for the search bar, at most 100 characters. A day or date ("friday", "dec 24", "12/24/2026") gives `day` with `span` `day` and that day's events. A month or year ("december", "2027") gives `day` (its first day) with `span` `month` or `year` and no events. A time ("3:30", "7pm") gives events starting then. Anything else is words, each found in the title, place, notes, person or calendar name, and "video call" finds Zoom, Meet, Teams and similar links. Events have the fields above plus `video`, coming up first (up to 30), then earlier ones newest first (up to 20). Only stored events are searched, so it works offline. The flow is page 9 of `diagrams/opencal.drawio`. |
| GET | `/api/people` | People with `id, name, color, avatar, visible, sort_order` |
| PATCH | `/api/people/{id}` | Update `visible` (the person filter) and other fields |

## Events

Writes go to the calendar service first. Local events change only in the sync that follows, so the screen always shows what the service holds. The flow is page 8 of `diagrams/opencal.drawio`.

| Method | Path | Does |
|---|---|---|
| POST | `/api/events` | Add an event: `{source_id, title, start, end, all_day, location, description}` |
| PATCH | `/api/events/{id}` | Change an event. `scope` is `this` or `series` for repeating events. Proton calendars accept only `series` for now: `this` returns 422 before anything is sent. |
| DELETE | `/api/events/{id}?scope=` | Delete an event, with the same `scope` |

Each returns 403 if the source isn't writable, 422 if openCal can't make that change on that service, and 502 with a plain message if the service refused or couldn't be reached. Nothing changes locally on failure.

## Admin

| Method | Path | Does |
|---|---|---|
| POST | `/api/people` | Add a person |
| DELETE | `/api/people/{id}` | Remove a person. Their sources become unassigned. |
| GET | `/api/sources` | Sources with `id, name, person_id, account_id, provider, color_override, enabled, writable, can_write, source_label, account_status, imported_at, last_synced_at, last_error, event_count`. Never the link. |
| POST | `/api/sources` | Add a share link: `{name, url, person_id}`, which creates an `ics` account if needed. Or add a calendar from a signed-in account (Proton, Outlook or iCloud): `{account_id, calendar_id, person_id, writable?}`. |
| POST | `/api/sources/import?name=&person_id=` | Import an `.ics` file sent as the raw request body (`Content-Type: text/calendar`). At most 10 MB, and it must parse. |
| POST | `/api/sources/import/usb` | Import a file from a USB stick: `{file_id, name, person_id}`, where `file_id` comes from `GET /api/usb/files`. Same checks as a sent file. |
| POST | `/api/sources/{id}/import` | Replace a file source with a newer file, sent the same way |
| PATCH | `/api/sources/{id}` | `name, person_id, color_override, enabled, writable`, or a new `url`. `writable` can only be turned on when `can_write` is true. |
| DELETE | `/api/sources/{id}` | Remove a source and its events |
| GET | `/api/accounts` | Accounts with `id, provider, label, status`. Never the secret. |
| POST | `/api/accounts/proton/connect` | Start a Proton sign-in: `{username, password, mailbox_password?}`. Returns `{state, attempt_id}`, where `state` is `connected`, `2fa_required` or `verification_required`. With `verification_required` it also returns `verify_url`, Proton's CAPTCHA page. |
| POST | `/api/accounts/proton/connect/{attempt_id}/verify` | Say the CAPTCHA is solved, with an empty body `{}`. openCal signs in again with Proton's verification token. Returns the same shape, keeping the same `attempt_id` if Proton still wants the check. |
| POST | `/api/accounts/proton/connect/{attempt_id}/2fa` | Send the 2FA code: `{code}`. Returns the same shape. |
| POST | `/api/accounts/microsoft/connect` | Start an Outlook sign-in. Returns `{state: "waiting", attempt_id, user_code, verification_uri, expires_in}`. |
| GET | `/api/accounts/microsoft/connect/{attempt_id}` | `{state}`: `waiting`, `connected` (with `account_id`), `expired` or `declined`. The screen asks every 2 seconds. |
| DELETE | `/api/accounts/microsoft/connect/{attempt_id}` | Cancel a waiting Outlook sign-in |
| POST | `/api/accounts/icloud/connect` | `{apple_id, app_password}`. Returns `{state: "connected", account_id}`, or 401 when Apple refuses. |
| GET | `/api/accounts/{id}/calendars` | The calendars this account can see (Proton, Outlook or iCloud), with names and `can_write` |
| DELETE | `/api/accounts/{id}` | Sign out, delete the session and remove the account's sources |
| POST | `/api/sync` | Wake the sync loop. Returns 202. |
| GET | `/api/sync/runs?source_id=` | Recent sync runs |
| GET | `/api/places?q=` | Towns on the list that ships with openCal, at most 8: `[{id, name, region, country, latitude, longitude, timezone, population}]`. Text after a comma narrows by region or country. `q` is at most 80 characters. Works offline. |
| GET | `/api/places/{id}` | One town with `utc_offset_minutes` and today's `sunrise` and `sunset` (UTC), for the picked page. 404 when it isn't on the list. |
| GET | `/api/location` | `{settings, place}`: the saved settings and the saved town, or `place` null for typed coordinates. |
| PUT | `/api/location` | Exactly one of: `{place_id}` saves the town with its time zone and turns Set automatically off; `{latitude, longitude}` saves only those (both null clears them), keeps the time zone and turns Set automatically off; `{auto: true}` turns Set automatically on and looks up the location now. Returns `{settings, place, system_timezone}`, where `system_timezone` says the Pi's own time zone was set too. 422 for any other body, 502 when the lookup doesn't work. |
| POST | `/api/location/auto` | Looks up the location from the wall's internet address now (first run) and turns Set automatically on. Same answer as `PUT /api/location`. 502 "Couldn't find your location from the internet. Type your town instead." when offline, when ipapi.co doesn't answer, or when no town is within 100 km. Nothing is saved then. |
| GET | `/api/settings` | Settings |
| PUT | `/api/settings` | Replace settings (validated) |

## Device

Wi-Fi and USB sticks on the Pi itself. The flows are pages 10 and 11 of `diagrams/opencal.drawio`.

| Method | Path | Does |
|---|---|---|
| GET | `/api/network` | `{wifi, connected, network, internet, clock_synced}`. `wifi` is true when this device can set up Wi-Fi (NetworkManager is there). `connected` is `ethernet`, `wifi` or null, and `network` is the Wi-Fi name in use. `internet` is NetworkManager's connectivity check, and `clock_synced` says the clock was set from the internet. |
| GET | `/api/wifi/networks` | Networks nearby: `[{ssid, bars, secure, connected}]`, one row per name with its strongest signal, the one in use first, then strongest first. `bars` is 1 to 4. Networks with no name are left out. |
| POST | `/api/wifi/connect` | Join a network: `{ssid, password?, hidden?}`. `hidden` is for a network typed in by name. Returns the same shape as `GET /api/network`. 401 when the password didn't work, 404 when the network isn't there, 409 while another change runs, 502 when it fails for another reason. |
| DELETE | `/api/wifi` | Forget the Wi-Fi network in use, so the wall stops joining it. |
| GET | `/api/usb/files` | `{plugged_in, files}`. Each file has `id, name, size, modified, too_big`. Only `.ics` files, at most 3 folders deep and 50 files. `id` is a hash of the file's place on the stick, never a path. |
| GET | `/api/usb/files/{id}` | `{name, events, first, last}`: how many events the file has and the days of the first and last. 404 if the file is gone, 413 if it is over 10 MB, 422 if it isn't a calendar file. |

The Wi-Fi routes return 503 with "Wi-Fi can only be set up on the openCal device" where NetworkManager isn't installed, such as a dev machine. The password is write-only, like every secret.

## Setup mode

Only when the server runs as the installer's sign-in helper (`OPENCAL_SETUP_TOKEN` set). On a wall these routes don't exist.

| Method | Path | Does |
|---|---|---|
| GET | `/api/setup/export` | The people, accounts and calendars made in the helper, with their secrets, as the setup file the card gets. Needs the `X-Setup-Token` header; anything else gets 404. The installer's core calls it, never the page. |

In setup mode the server also lets the installer's window (`tauri://localhost`) call it.

## Later

| Version | Method | Path |
|---|---|---|
| V4 | POST | `/api/accounts/{provider}/connect`: sign-in for Notion and generic CalDAV (see [auth.md](auth.md)) |
| V2 | POST | `/api/pair`: pair a phone or laptop for LAN admin |
| V3 | | `/api/chores`, `/api/lists`, `/api/meals` |

## Errors

Errors use `{"detail": "message"}` with a fitting status: 400 for a bad range, 401 for a wrong Proton password, 2FA code, iCloud app-specific password or Wi-Fi password, 403 for a write to a read-only source, 404 for a missing item, 422 for invalid input or a change the service doesn't support, 502 when a calendar service fails. Messages are written for people and never include URLs, tokens or stack traces.

## Rules

- Secret fields (share links, passwords, Wi-Fi passwords, tokens, sessions) are write-only. They can be set but are never returned or logged.
- Validation errors (422) say which field is wrong but never echo the value sent, so a mistyped password or link can't come back in a response.
- All input is validated by Pydantic models. Colors must match `^#[0-9a-fA-F]{6}$` or be a person color key.
