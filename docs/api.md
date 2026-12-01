# API

JSON over HTTP, all under `/api`. FastAPI serves interactive docs at `/docs` in development. Only the server and the screen on the same device use it unless LAN admin is enabled (see [auth.md](auth.md)).

Times: timed values are UTC ISO 8601 (`2026-12-01T17:30:00Z`). All-day values are dates (`2026-12-01`), with an exclusive end.

## Screen

| Method | Path | Returns |
|---|---|---|
| GET | `/api/status` | `{sync_version, syncing, last_sync}`. Polled every 30 seconds. |
| GET | `/api/theme` | `{mode, effective, next_change, sunrise, sunset}` |
| GET | `/api/events?start=&end=` | Events in the range, at most 62 days. Each has `id, source_id, person_id, color, tint, title, location, description, all_day, start, end`. |
| GET | `/api/people` | People with `id, name, color, avatar, visible, sort_order` |
| PATCH | `/api/people/{id}` | Update `visible` (the person filter) and other fields |

## Admin

| Method | Path | Does |
|---|---|---|
| POST | `/api/people` | Add a person |
| DELETE | `/api/people/{id}` | Remove a person. Their sources become unassigned. |
| GET | `/api/sources` | Sources with `id, name, person_id, provider, enabled, writable, source_label, last_synced_at, last_error, event_count`. Never the link. |
| POST | `/api/sources` | Add a share link: `{name, url, person_id}`. Creates an `ics` account if needed. |
| PATCH | `/api/sources/{id}` | `name, person_id, color_override, enabled`, or a new `url` |
| DELETE | `/api/sources/{id}` | Remove a source and its events |
| POST | `/api/sync` | Wake the sync loop. Returns 202. |
| GET | `/api/sync/runs?source_id=` | Recent sync runs |
| GET | `/api/settings` | Settings |
| PUT | `/api/settings` | Replace settings (validated) |

## Later

| Version | Method | Path |
|---|---|---|
| V2 | POST, PATCH, DELETE | `/api/events`: write back to a writable source |
| V2 | POST | `/api/accounts/{provider}/connect`: start a sign-in (see [auth.md](auth.md)) |
| V2 | POST | `/api/pair`: pair a phone or laptop for LAN admin |
| V3 | | `/api/chores`, `/api/lists`, `/api/meals` |

## Errors

Errors use `{"detail": "message"}` with a fitting status: 400 for a bad range, 404 for a missing item, 422 for invalid input. Messages are written for people and never include URLs, tokens or stack traces.

## Rules

- Secret fields (share links, tokens) are write-only. They can be set but are never returned.
- All input is validated by Pydantic models. Colors must match `^#[0-9a-fA-F]{6}$` or be a person color key.
