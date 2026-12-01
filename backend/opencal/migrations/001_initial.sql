-- Version 1 schema. See docs/database.md.
-- Never edit this file after release. Add 002_*.sql instead.

CREATE TABLE household (
    id         INTEGER PRIMARY KEY,
    name       TEXT    NOT NULL,
    created_at TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE person (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES household(id) ON DELETE CASCADE,
    name         TEXT    NOT NULL,
    color        TEXT    NOT NULL,                 -- person color key from the design system
    avatar       TEXT,                             -- an initial now, an image path later
    sort_order   INTEGER NOT NULL DEFAULT 0,
    visible      INTEGER NOT NULL DEFAULT 1 CHECK (visible IN (0, 1))
);
CREATE INDEX person_by_household ON person(household_id, sort_order);

CREATE TABLE account (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES household(id) ON DELETE CASCADE,
    provider     TEXT    NOT NULL
                 CHECK (provider IN ('proton', 'google', 'microsoft', 'icloud', 'notion', 'caldav', 'ics')),
    label        TEXT    NOT NULL,
    auth_type    TEXT    NOT NULL
                 CHECK (auth_type IN ('share_link', 'oauth', 'password', 'token')),
    secret       BLOB,                             -- encrypted; NULL for share links
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
CREATE INDEX account_by_household ON account(household_id);

CREATE TABLE calendar_source (
    id             INTEGER PRIMARY KEY,
    account_id     INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE,
    person_id      INTEGER REFERENCES person(id) ON DELETE SET NULL,  -- NULL: not assigned yet
    name           TEXT    NOT NULL,
    remote_ref     BLOB    NOT NULL,               -- encrypted share link or remote id: a secret
    color_override TEXT,
    enabled        INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
    writable       INTEGER NOT NULL DEFAULT 0 CHECK (writable IN (0, 1)),
    sync_key       TEXT,
    last_synced_at TEXT,
    last_error     TEXT                            -- a safe message, never a URL
);
CREATE INDEX calendar_source_by_account ON calendar_source(account_id);
CREATE INDEX calendar_source_by_person ON calendar_source(person_id);

-- Expanded occurrences. Repeats are unrolled at sync time.
CREATE TABLE event (
    id            INTEGER PRIMARY KEY,
    source_id     INTEGER NOT NULL REFERENCES calendar_source(id) ON DELETE CASCADE,
    uid           TEXT    NOT NULL,
    recurrence_id TEXT,
    title         TEXT    NOT NULL,
    location      TEXT,
    description   TEXT,
    all_day       INTEGER NOT NULL CHECK (all_day IN (0, 1)),
    starts_at     TEXT    NOT NULL,  -- timed: UTC ISO 8601; all-day: YYYY-MM-DD
    ends_at       TEXT    NOT NULL,  -- exclusive, same format as starts_at
    range_start   TEXT    NOT NULL,  -- UTC bounds for range queries only
    range_end     TEXT    NOT NULL
);
CREATE INDEX event_by_range ON event(range_start, range_end);
CREATE INDEX event_by_source ON event(source_id);

CREATE TABLE sync_run (
    id          INTEGER PRIMARY KEY,
    source_id   INTEGER NOT NULL REFERENCES calendar_source(id) ON DELETE CASCADE,
    started_at  TEXT    NOT NULL,
    finished_at TEXT,
    status      TEXT    CHECK (status IN ('ok', 'unchanged', 'failed')),
    message     TEXT                               -- a safe message
);
CREATE INDEX sync_run_by_source ON sync_run(source_id, id);

CREATE TABLE setting (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL  -- JSON
);
