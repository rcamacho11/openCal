"""SQLite storage."""

from __future__ import annotations

import re
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

MIGRATIONS_DIR = Path(__file__).parent / "migrations"
_MIGRATION_NAME = re.compile(r"^(\d{3})_[a-z0-9_]+\.sql$")


class MigrationError(Exception):
    """The migrations folder is malformed or the database is newer than this code."""


def list_migrations(directory: Path = MIGRATIONS_DIR) -> list[tuple[int, Path]]:
    """Return (version, path) pairs in order. Versions must run 1, 2, 3 with no gaps."""
    found: list[tuple[int, Path]] = []
    for path in sorted(directory.glob("*.sql")):
        match = _MIGRATION_NAME.match(path.name)
        if not match:
            raise MigrationError(f"Bad migration file name: {path.name}")
        found.append((int(match.group(1)), path))
    for expected, (version, path) in enumerate(found, start=1):
        if version != expected:
            raise MigrationError(f"Expected migration {expected:03d}, found {path.name}")
    return found


def migrate(conn: sqlite3.Connection, directory: Path = MIGRATIONS_DIR) -> int:
    """Apply every migration newer than PRAGMA user_version and return the new version.

    Each file runs in its own transaction together with the version bump, so a
    failed migration leaves the database at the previous version.
    """
    migrations = list_migrations(directory)
    current = conn.execute("PRAGMA user_version").fetchone()[0]
    if current > len(migrations):
        raise MigrationError(
            f"Database is at version {current}, but this code only knows {len(migrations)}"
        )
    for version, path in migrations[current:]:
        script = f"BEGIN;\n{path.read_text()}\n;PRAGMA user_version = {version};\nCOMMIT;"
        try:
            conn.executescript(script)
        except BaseException:
            if conn.in_transaction:
                conn.rollback()
            raise
        current = version
    return current

SCHEMA = """
CREATE TABLE IF NOT EXISTS calendars (
    id             INTEGER PRIMARY KEY,
    name           TEXT    NOT NULL,
    color          TEXT    NOT NULL,
    source_url     TEXT    NOT NULL,   -- secret: never returned by the API
    enabled        INTEGER NOT NULL DEFAULT 1,
    sync_key       TEXT,               -- hash of last processed feed + day + tz
    last_synced_at TEXT,
    last_error     TEXT,
    created_at     TEXT    NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

-- Expanded occurrences (recurring events are unrolled at sync time).
CREATE TABLE IF NOT EXISTS events (
    id           INTEGER PRIMARY KEY,
    calendar_id  INTEGER NOT NULL REFERENCES calendars(id) ON DELETE CASCADE,
    uid          TEXT    NOT NULL,
    title        TEXT    NOT NULL,
    location     TEXT,
    description  TEXT,
    all_day      INTEGER NOT NULL,
    starts_at    TEXT    NOT NULL,  -- timed: UTC ISO 8601; all-day: YYYY-MM-DD
    ends_at      TEXT    NOT NULL,  -- exclusive, same format as starts_at
    range_start  TEXT    NOT NULL,  -- UTC ISO bounds used only for range queries
    range_end    TEXT    NOT NULL
);
CREATE INDEX IF NOT EXISTS events_by_range ON events(range_start, range_end);
CREATE INDEX IF NOT EXISTS events_by_calendar ON events(calendar_id);

CREATE TABLE IF NOT EXISTS settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL  -- JSON
);
"""


def init_db(path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(path)
    try:
        conn.execute("PRAGMA journal_mode=WAL")
        conn.executescript(SCHEMA)
        conn.commit()
    finally:
        conn.close()


@contextmanager
def connect(path: Path) -> Iterator[sqlite3.Connection]:
    """Open a connection, commit on success, roll back on error, always close."""
    conn = sqlite3.connect(path, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys=ON")
    try:
        yield conn
        conn.commit()
    except BaseException:
        conn.rollback()
        raise
    finally:
        conn.close()
