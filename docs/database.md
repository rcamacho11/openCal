# Database

SQLite, one file at `$OPENCAL_DATA_DIR/opencal.db` (default `~/.local/share/opencal/`). It runs in WAL mode with foreign keys on, and every write happens in a transaction. The ERD is page 1 of `diagrams/opencal.drawio`.

## Tables

### household
One row for now. It exists so people and accounts have an owner, and so several households could share a device later.

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | |
| name | TEXT | |
| created_at | TEXT | UTC ISO 8601 |

### person
| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | |
| household_id | INTEGER FK | |
| name | TEXT | |
| color | TEXT | A person color key (`blue`, `purple`, ...) from the design system |
| avatar | TEXT | An initial now, an image path later |
| sort_order | INTEGER | |
| visible | INTEGER | 0 or 1. The person filter on screen. |

### account
How we reach a service. A share link account has no login. A login account (V2+) holds tokens.

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | |
| household_id | INTEGER FK | |
| provider | TEXT | `proton`, `google`, `microsoft`, `icloud`, `notion`, `caldav`, `ics` |
| label | TEXT | e.g. "Jordan's Proton" |
| auth_type | TEXT | `share_link` or `oauth`, `password`, `token` |
| secret | BLOB | Encrypted. Tokens or session data. NULL for share links. |
| created_at | TEXT | |

### calendar_source
One calendar from an account, shown under one person.

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | |
| account_id | INTEGER FK | |
| person_id | INTEGER FK, nullable | NULL means not assigned yet. Deleting the person sets it back to NULL. |
| name | TEXT | |
| remote_ref | BLOB | Encrypted. The share link, or the remote calendar id. |
| color_override | TEXT, nullable | |
| enabled | INTEGER | |
| writable | INTEGER | True only when the provider and account allow writes |
| sync_key | TEXT | Hash used to skip unchanged data |
| last_synced_at | TEXT | |
| last_error | TEXT | A safe message, never a URL |

### event
Expanded occurrences. Repeats are unrolled at sync time, so a query never has to expand them.

| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | |
| source_id | INTEGER FK | ON DELETE CASCADE |
| uid | TEXT | The iCalendar UID |
| recurrence_id | TEXT, nullable | Which instance of a series, needed for edits in V2 |
| title, location, description | TEXT | |
| all_day | INTEGER | |
| starts_at, ends_at | TEXT | Timed: UTC ISO 8601. All-day: YYYY-MM-DD, with an exclusive end. |
| range_start, range_end | TEXT | UTC bounds for range queries. All-day bounds are padded by 14 hours. |

Indexes: `(range_start, range_end)` and `(source_id)`.

### sync_run
| Column | Type | Notes |
|---|---|---|
| id | INTEGER PK | |
| source_id | INTEGER FK | ON DELETE CASCADE |
| started_at, finished_at | TEXT | |
| status | TEXT | `ok`, `unchanged`, `failed` |
| message | TEXT | A safe message |

Keep the last 200 runs for each source.

### setting
| Column | Type | Notes |
|---|---|---|
| key | TEXT PK | `theme_mode`, `latitude`, `longitude`, `timezone`, `refresh_minutes`, `week_start` |
| value | TEXT | JSON |

## Indexes and rules

- Indexes: `event(range_start, range_end)`, `event(source_id)`, `person(household_id, sort_order)`, `account(household_id)`, `calendar_source(account_id)`, `calendar_source(person_id)`, `sync_run(source_id, id)`.
- Deleting a household removes its people and accounts. Deleting an account removes its sources. Deleting a source removes its events and sync runs.
- `provider`, `auth_type` and `status` only accept the values listed above, and every 0 or 1 column only accepts 0 or 1.

## Migrations

- `PRAGMA user_version` holds the schema version.
- Migrations are numbered SQL files in `backend/opencal/migrations/` (`001_initial.sql`, `002_...`) and run in order at startup. Each file runs in its own transaction with its version bump, so a failed one leaves the database at the version before it.
- Numbers must run 1, 2, 3 with no gaps. A database newer than the code refuses to start.
- Never edit a released migration. Add a new one.

## Backups

The database can be rebuilt from the calendar services, except people, accounts and settings. `opencal backup` (planned) writes those to a JSON file, with secrets left out.
