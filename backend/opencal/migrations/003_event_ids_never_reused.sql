-- Event ids are never reused (issue #21).
-- Each sync deletes a source's events and inserts them again. Without
-- AUTOINCREMENT, SQLite hands the freed ids to the new rows, so an id the
-- screen still holds could name a different event and an edit or delete
-- would hit the wrong one. With it, an old id finds nothing (404) instead.
-- Nothing references event, so the rebuild needs no foreign key changes.

CREATE TABLE event_new (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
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
    range_end     TEXT    NOT NULL,
    remote_id     TEXT               -- the service's own event id, for edits
);
INSERT INTO event_new (id, source_id, uid, recurrence_id, title, location, description, all_day,
                       starts_at, ends_at, range_start, range_end, remote_id)
    SELECT id, source_id, uid, recurrence_id, title, location, description, all_day,
           starts_at, ends_at, range_start, range_end, remote_id FROM event;
DROP TABLE event;
ALTER TABLE event_new RENAME TO event;
CREATE INDEX event_by_range ON event(range_start, range_end);
CREATE INDEX event_by_source ON event(source_id);
