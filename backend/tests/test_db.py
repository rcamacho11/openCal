"""Database: migrations, schema and connection settings."""

from __future__ import annotations

import re
import sqlite3
from pathlib import Path

import pytest

from opencal import db
from opencal.db import MIGRATIONS_DIR, MigrationError, migrate

DATABASE_DOC = Path(__file__).parents[2] / "docs" / "database.md"

TABLES = {"household", "person", "account", "calendar_source", "event", "sync_run", "setting"}
INDEXES = {
    "person_by_household",
    "account_by_household",
    "calendar_source_by_account",
    "calendar_source_by_person",
    "event_by_range",
    "event_by_source",
    "sync_run_by_source",
}


def _write(directory: Path, name: str, sql: str) -> None:
    directory.mkdir(exist_ok=True)
    (directory / name).write_text(sql)


def _version(conn: sqlite3.Connection) -> int:
    return conn.execute("PRAGMA user_version").fetchone()[0]


def _tables(conn: sqlite3.Connection) -> set[str]:
    rows = conn.execute("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'")
    return {name for (name,) in rows}


def test_migrations_run_in_order_and_set_user_version(tmp_path: Path) -> None:
    migrations = tmp_path / "migrations"
    _write(migrations, "001_first.sql", "CREATE TABLE a (id INTEGER PRIMARY KEY);")
    _write(migrations, "002_second.sql", "CREATE TABLE b (a_id INTEGER REFERENCES a(id));")
    conn = sqlite3.connect(tmp_path / "test.db")

    assert migrate(conn, migrations) == 2
    assert _version(conn) == 2
    assert {"a", "b"} <= _tables(conn)


def test_migrate_is_safe_to_run_twice(tmp_path: Path) -> None:
    migrations = tmp_path / "migrations"
    _write(migrations, "001_first.sql", "CREATE TABLE a (id INTEGER PRIMARY KEY);")
    conn = sqlite3.connect(tmp_path / "test.db")

    migrate(conn, migrations)
    assert migrate(conn, migrations) == 1


def test_only_new_migrations_run(tmp_path: Path) -> None:
    migrations = tmp_path / "migrations"
    _write(migrations, "001_first.sql", "CREATE TABLE a (id INTEGER PRIMARY KEY);")
    conn = sqlite3.connect(tmp_path / "test.db")
    migrate(conn, migrations)

    _write(migrations, "002_second.sql", "CREATE TABLE b (id INTEGER PRIMARY KEY);")
    assert migrate(conn, migrations) == 2
    assert "b" in _tables(conn)


def test_failed_migration_rolls_back_and_keeps_version(tmp_path: Path) -> None:
    migrations = tmp_path / "migrations"
    _write(migrations, "001_first.sql", "CREATE TABLE a (id INTEGER PRIMARY KEY);")
    _write(migrations, "002_broken.sql", "CREATE TABLE b (id INTEGER);\nNOT VALID SQL;")
    conn = sqlite3.connect(tmp_path / "test.db")

    with pytest.raises(sqlite3.Error):
        migrate(conn, migrations)

    assert _version(conn) == 1
    assert "b" not in _tables(conn)


def test_gap_in_numbers_is_rejected(tmp_path: Path) -> None:
    migrations = tmp_path / "migrations"
    _write(migrations, "001_first.sql", "SELECT 1;")
    _write(migrations, "003_third.sql", "SELECT 1;")

    with pytest.raises(MigrationError):
        migrate(sqlite3.connect(tmp_path / "test.db"), migrations)


def test_bad_file_name_is_rejected(tmp_path: Path) -> None:
    migrations = tmp_path / "migrations"
    _write(migrations, "1_first.sql", "SELECT 1;")

    with pytest.raises(MigrationError):
        migrate(sqlite3.connect(tmp_path / "test.db"), migrations)


def test_database_newer_than_code_is_rejected(tmp_path: Path) -> None:
    migrations = tmp_path / "migrations"
    _write(migrations, "001_first.sql", "SELECT 1;")
    conn = sqlite3.connect(tmp_path / "test.db")
    conn.execute("PRAGMA user_version = 5")

    with pytest.raises(MigrationError):
        migrate(conn, migrations)


# The real schema (001_initial.sql and later).


@pytest.fixture
def db_path(tmp_path: Path) -> Path:
    path = tmp_path / "opencal.db"
    db.init_db(path)
    return path


def _indexes(conn: sqlite3.Connection) -> set[str]:
    rows = conn.execute(
        "SELECT name FROM sqlite_master WHERE type = 'index' AND name NOT LIKE 'sqlite_%'"
    )
    return {name for (name,) in rows}


def _documented_columns() -> dict[str, set[str]]:
    """Read each table's columns from the tables in docs/database.md."""
    tables: dict[str, set[str]] = {}
    current = None
    for line in DATABASE_DOC.read_text().splitlines():
        heading = re.match(r"^### (\w+)$", line)
        if heading:
            current = heading.group(1)
            tables[current] = set()
        elif line.startswith("## "):
            current = None
        elif current and line.startswith("| ") and not line.startswith(("| Column", "|---")):
            first_cell = line.split("|")[1]
            tables[current] |= {name.strip() for name in first_cell.split(",")}
    return tables


def _seed_source(conn: sqlite3.Connection) -> int:
    """A household, a person, a share link account and one source. Returns the source id."""
    conn.execute("INSERT INTO household (id, name) VALUES (1, 'Home')")
    conn.execute("INSERT INTO person (id, household_id, name, color) VALUES (1, 1, 'Alex', 'blue')")
    conn.execute(
        "INSERT INTO account (id, household_id, provider, label, auth_type)"
        " VALUES (1, 1, 'proton', 'Alex Proton', 'share_link')"
    )
    conn.execute(
        "INSERT INTO calendar_source (id, account_id, person_id, name, remote_ref)"
        " VALUES (1, 1, 1, 'Personal', x'00')"
    )
    return 1


def _add_event(conn: sqlite3.Connection, source_id: int) -> None:
    conn.execute(
        "INSERT INTO event (source_id, uid, title, all_day, starts_at, ends_at, range_start, range_end)"
        " VALUES (?, 'u1', 'Dentist', 0, '2026-12-01T15:00:00Z', '2026-12-01T16:00:00Z',"
        " '2026-12-01T15:00:00Z', '2026-12-01T16:00:00Z')",
        (source_id,),
    )


def test_fresh_database_has_every_table_and_index(db_path: Path) -> None:
    with db.connect(db_path) as conn:
        assert TABLES == _tables(conn)
        assert INDEXES == _indexes(conn)
        assert _version(conn) == len(db.list_migrations(MIGRATIONS_DIR))


def test_columns_match_database_doc(db_path: Path) -> None:
    documented = _documented_columns()
    assert set(documented) == TABLES
    with db.connect(db_path) as conn:
        for table, columns in documented.items():
            actual = {row["name"] for row in conn.execute(f"PRAGMA table_info({table})")}
            assert actual == columns, table


def test_init_db_is_safe_to_run_twice(db_path: Path) -> None:
    with db.connect(db_path) as conn:
        _seed_source(conn)

    db.init_db(db_path)

    with db.connect(db_path) as conn:
        assert conn.execute("SELECT COUNT(*) FROM calendar_source").fetchone()[0] == 1


def test_deleting_a_source_deletes_its_events_and_runs(db_path: Path) -> None:
    with db.connect(db_path) as conn:
        source_id = _seed_source(conn)
        _add_event(conn, source_id)
        conn.execute(
            "INSERT INTO sync_run (source_id, started_at, status) VALUES (?, '2026-12-01T15:00:00Z', 'ok')",
            (source_id,),
        )

    with db.connect(db_path) as conn:
        conn.execute("DELETE FROM calendar_source WHERE id = ?", (source_id,))

    with db.connect(db_path) as conn:
        assert conn.execute("SELECT COUNT(*) FROM event").fetchone()[0] == 0
        assert conn.execute("SELECT COUNT(*) FROM sync_run").fetchone()[0] == 0


def test_deleting_a_person_unassigns_their_sources(db_path: Path) -> None:
    with db.connect(db_path) as conn:
        source_id = _seed_source(conn)

    with db.connect(db_path) as conn:
        conn.execute("DELETE FROM person WHERE id = 1")

    with db.connect(db_path) as conn:
        row = conn.execute("SELECT person_id FROM calendar_source WHERE id = ?", (source_id,)).fetchone()
        assert row["person_id"] is None


def test_foreign_keys_are_enforced(db_path: Path) -> None:
    with pytest.raises(sqlite3.IntegrityError), db.connect(db_path) as conn:
        _add_event(conn, source_id=999)


def test_wal_is_on(db_path: Path) -> None:
    with db.connect(db_path) as conn:
        assert conn.execute("PRAGMA journal_mode").fetchone()[0] == "wal"


def test_transaction_rolls_back_on_error(db_path: Path) -> None:
    with pytest.raises(RuntimeError), db.connect(db_path) as conn:
        conn.execute("INSERT INTO household (name) VALUES ('Home')")
        raise RuntimeError("boom")

    with db.connect(db_path) as conn:
        assert conn.execute("SELECT COUNT(*) FROM household").fetchone()[0] == 0


def test_migration_002_keeps_accounts_and_sources(tmp_path: Path) -> None:
    """Rebuilding the account table must not cascade-delete calendar sources."""
    path = tmp_path / "old.db"
    conn = db.open_db(path)
    first = [m for m in db.list_migrations(MIGRATIONS_DIR) if m[0] == 1][0][1]
    conn.executescript(f"BEGIN;\n{first.read_text()}\n;PRAGMA user_version = 1;\nCOMMIT;")
    conn.execute("INSERT INTO household (name) VALUES ('Home')")
    conn.execute("INSERT INTO account (household_id, provider, label, auth_type) VALUES (1, 'ics', 'Links', 'share_link')")
    conn.execute("INSERT INTO calendar_source (account_id, name, remote_ref) VALUES (1, 'Jo', 'x')")
    conn.commit()

    migrate(conn)

    assert conn.execute("SELECT COUNT(*) FROM calendar_source").fetchone()[0] == 1
    assert conn.execute("SELECT status FROM account").fetchone()[0] == "ok"
    assert conn.execute("PRAGMA foreign_keys").fetchone()[0] == 1
    conn.execute("INSERT INTO account (household_id, provider, label, auth_type) VALUES (1, 'ics', 'Files', 'file')")


def test_migration_003_keeps_events_and_their_ids(tmp_path: Path) -> None:
    """Rebuilding the event table for AUTOINCREMENT keeps every event, and new ids go past the old ones."""
    path = tmp_path / "old.db"
    conn = db.open_db(path)
    for version, file in db.list_migrations(MIGRATIONS_DIR)[:2]:
        conn.executescript(f"BEGIN;\n{file.read_text()}\n;PRAGMA user_version = {version};\nCOMMIT;")
    conn.execute("INSERT INTO household (name) VALUES ('Home')")
    conn.execute("INSERT INTO account (household_id, provider, label, auth_type) VALUES (1, 'ics', 'Files', 'file')")
    conn.execute("INSERT INTO calendar_source (account_id, name, remote_ref) VALUES (1, 'Jo', 'x')")
    conn.execute("INSERT INTO event (id, source_id, uid, title, all_day, starts_at, ends_at, range_start, range_end, remote_id) "
                 "VALUES (7, 1, 'u', 'Dentist', 0, 'a', 'b', 'a', 'b', 'r1')")
    conn.commit()

    migrate(conn)

    assert [tuple(r) for r in conn.execute("SELECT id, title, remote_id FROM event")] == [(7, "Dentist", "r1")]
    conn.execute("DELETE FROM event")
    conn.execute("INSERT INTO event (source_id, uid, title, all_day, starts_at, ends_at, range_start, range_end) "
                 "VALUES (1, 'v', 'Piano', 0, 'a', 'b', 'a', 'b')")
    assert conn.execute("SELECT id FROM event").fetchone()[0] == 8
