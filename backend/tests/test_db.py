"""Database: migrations, schema and connection settings."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import pytest

from opencal.db import MigrationError, migrate


def _write(directory: Path, name: str, sql: str) -> None:
    directory.mkdir(exist_ok=True)
    (directory / name).write_text(sql)


def _version(conn: sqlite3.Connection) -> int:
    return conn.execute("PRAGMA user_version").fetchone()[0]


def _tables(conn: sqlite3.Connection) -> set[str]:
    rows = conn.execute("SELECT name FROM sqlite_master WHERE type = 'table'")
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
