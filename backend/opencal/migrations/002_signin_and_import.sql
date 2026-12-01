-- opencal: foreign_keys off
-- Proton sign-in and .ics file import (docs/decisions.md, 2026-12-01).
-- The account table is rebuilt to allow auth_type 'file' and add status.
-- Foreign keys are off while it runs, so dropping the old table doesn't
-- cascade to calendar sources. The runner checks every key before commit.

CREATE TABLE account_new (
    id           INTEGER PRIMARY KEY,
    household_id INTEGER NOT NULL REFERENCES household(id) ON DELETE CASCADE,
    provider     TEXT    NOT NULL
                 CHECK (provider IN ('proton', 'google', 'microsoft', 'icloud', 'notion', 'caldav', 'ics')),
    label        TEXT    NOT NULL,
    auth_type    TEXT    NOT NULL
                 CHECK (auth_type IN ('share_link', 'file', 'password', 'oauth', 'token')),
    secret       BLOB,                             -- encrypted session or tokens; never a password
    status       TEXT    NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'reconnect_needed')),
    created_at   TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);
INSERT INTO account_new (id, household_id, provider, label, auth_type, secret, created_at)
    SELECT id, household_id, provider, label, auth_type, secret, created_at FROM account;
DROP TABLE account;
ALTER TABLE account_new RENAME TO account;
CREATE INDEX account_by_household ON account(household_id);

ALTER TABLE calendar_source ADD COLUMN imported_at TEXT;  -- file sources only

ALTER TABLE event ADD COLUMN remote_id TEXT;  -- the service's own event id, for edits
