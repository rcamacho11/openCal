"""SQLite storage: connections, transactions and migrations. See docs/database.md."""

from __future__ import annotations

import re
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path

MIGRATIONS_DIR = Path(__file__).parent / "migrations"
_MIGRATION_NAME = re.compile(r"^(\d{3})_[a-z0-9_]+\.sql$")
# First line of a migration that must run with foreign keys off (table rebuilds).
FOREIGN_KEYS_OFF = "-- opencal: foreign_keys off"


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
        sql = path.read_text()
        # A migration that rebuilds a table turns foreign keys off while it
        # runs, as SQLite's docs advise, and must leave every key valid.
        keys_off = sql.startswith(FOREIGN_KEYS_OFF)
        if keys_off:
            conn.execute("PRAGMA foreign_keys = OFF")
        try:
            conn.executescript(f"BEGIN;\n{sql}\n;PRAGMA user_version = {version};")
            if keys_off and conn.execute("PRAGMA foreign_key_check").fetchall():
                raise MigrationError(f"{path.name} left broken foreign keys")
            conn.commit()
        except BaseException:
            if conn.in_transaction:
                conn.rollback()
            raise
        finally:
            if keys_off:
                conn.execute("PRAGMA foreign_keys = ON")
        current = version
    return current


def open_db(path: Path) -> sqlite3.Connection:
    """Open a connection with the settings every connection needs.

    Foreign keys are off by default in SQLite and must be turned on per
    connection, or ON DELETE CASCADE does nothing.
    """
    conn = sqlite3.connect(path, timeout=10)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def transaction(conn: sqlite3.Connection) -> Iterator[sqlite3.Connection]:
    """Run a block as one transaction: commit on success, roll back on any error."""
    conn.execute("BEGIN")
    try:
        yield conn
    except BaseException:
        conn.rollback()
        raise
    conn.commit()


def init_db(path: Path) -> None:
    """Create the data dir and database if needed, turn on WAL, and run migrations."""
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = open_db(path)
    try:
        # WAL is stored in the file, so setting it once is enough.
        conn.execute("PRAGMA journal_mode = WAL")
        migrate(conn)
    finally:
        conn.close()


@contextmanager
def connect(path: Path) -> Iterator[sqlite3.Connection]:
    """Open a connection, run the block in one transaction, always close."""
    conn = open_db(path)
    try:
        with transaction(conn):
            yield conn
    finally:
        conn.close()
