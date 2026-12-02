"""Reads and writes for the tables in docs/database.md.

Every function takes an open connection, so callers decide the transaction.
Secret columns (`account.secret`, `calendar_source.remote_ref`) go in and out
encrypted; decrypting is the caller's job, through `SecretBox`.
"""

from __future__ import annotations

import sqlite3
from collections.abc import Iterable

from .ics import Occurrence

PERSON_COLORS = ("blue", "purple", "rose", "green", "amber", "teal", "orange", "slate")
RUNS_KEPT = 200

ICS_LABELS = {"share_link": "Share links", "file": "Imported files"}


def household_id(conn: sqlite3.Connection) -> int:
    row = conn.execute("SELECT id FROM household ORDER BY id LIMIT 1").fetchone()
    if row:
        return row["id"]
    return conn.execute("INSERT INTO household (name) VALUES ('Home')").lastrowid


# ---------------------------------------------------------------- people

def _person(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "name": row["name"],
        "color": row["color"],
        "avatar": row["avatar"],
        "visible": bool(row["visible"]),
        "sort_order": row["sort_order"],
    }


def list_people(conn: sqlite3.Connection) -> list[dict]:
    rows = conn.execute("SELECT * FROM person ORDER BY sort_order, id")
    return [_person(r) for r in rows]


def get_person(conn: sqlite3.Connection, person_id: int) -> dict | None:
    row = conn.execute("SELECT * FROM person WHERE id = ?", (person_id,)).fetchone()
    return _person(row) if row else None


def add_person(conn: sqlite3.Connection, name: str, color: str, avatar: str | None) -> dict:
    order = conn.execute("SELECT COALESCE(MAX(sort_order), -1) + 1 FROM person").fetchone()[0]
    person_id = conn.execute(
        "INSERT INTO person (household_id, name, color, avatar, sort_order) VALUES (?, ?, ?, ?, ?)",
        (household_id(conn), name, color, avatar or name[:1].upper(), order),
    ).lastrowid
    return get_person(conn, person_id)  # type: ignore[return-value]


def update_person(conn: sqlite3.Connection, person_id: int, changes: dict) -> dict | None:
    allowed = {k: v for k, v in changes.items() if k in {"name", "color", "avatar", "visible", "sort_order"}}
    if "visible" in allowed:
        allowed["visible"] = int(bool(allowed["visible"]))
    if allowed:
        sets = ", ".join(f"{k} = ?" for k in allowed)
        conn.execute(f"UPDATE person SET {sets} WHERE id = ?", (*allowed.values(), person_id))
    return get_person(conn, person_id)


def delete_person(conn: sqlite3.Connection, person_id: int) -> bool:
    return conn.execute("DELETE FROM person WHERE id = ?", (person_id,)).rowcount > 0


# ---------------------------------------------------------------- accounts

def _account(row: sqlite3.Row) -> dict:
    return {"id": row["id"], "provider": row["provider"], "label": row["label"],
            "auth_type": row["auth_type"], "status": row["status"]}


def list_accounts(conn: sqlite3.Connection) -> list[dict]:
    return [_account(r) for r in conn.execute("SELECT * FROM account ORDER BY id")]


def get_account_row(conn: sqlite3.Connection, account_id: int) -> sqlite3.Row | None:
    return conn.execute("SELECT * FROM account WHERE id = ?", (account_id,)).fetchone()


def ics_account(conn: sqlite3.Connection, auth_type: str) -> int:
    """The shared account that holds every share link, or every imported file."""
    row = conn.execute(
        "SELECT id FROM account WHERE provider = 'ics' AND auth_type = ? ORDER BY id LIMIT 1", (auth_type,)
    ).fetchone()
    if row:
        return row["id"]
    return conn.execute(
        "INSERT INTO account (household_id, provider, label, auth_type) VALUES (?, 'ics', ?, ?)",
        (household_id(conn), ICS_LABELS[auth_type], auth_type),
    ).lastrowid


def add_account(conn: sqlite3.Connection, provider: str, auth_type: str, label: str, secret: str) -> int:
    return conn.execute(
        "INSERT INTO account (household_id, provider, label, auth_type, secret) VALUES (?, ?, ?, ?, ?)",
        (household_id(conn), provider, label, auth_type, secret),
    ).lastrowid


def add_proton_account(conn: sqlite3.Connection, label: str, secret: str) -> int:
    return add_account(conn, "proton", "password", label, secret)


def save_signed_in_account(conn: sqlite3.Connection, provider: str, auth_type: str, label: str, secret: str) -> int:
    """Add a signed-in account, or give an existing one with the same name its new sign-in."""
    row = conn.execute(
        "SELECT id FROM account WHERE provider = ? AND auth_type = ? AND label = ? ORDER BY id LIMIT 1",
        (provider, auth_type, label),
    ).fetchone()
    if row is None:
        return add_account(conn, provider, auth_type, label, secret)
    save_account_secret(conn, row["id"], secret)
    set_account_status(conn, row["id"], "ok")
    return row["id"]


def save_account_secret(conn: sqlite3.Connection, account_id: int, secret: str) -> None:
    conn.execute("UPDATE account SET secret = ? WHERE id = ?", (secret, account_id))


def set_account_status(conn: sqlite3.Connection, account_id: int, status: str) -> None:
    conn.execute("UPDATE account SET status = ? WHERE id = ?", (status, account_id))


def delete_account(conn: sqlite3.Connection, account_id: int) -> bool:
    return conn.execute("DELETE FROM account WHERE id = ?", (account_id,)).rowcount > 0


# ---------------------------------------------------------------- sources

SOURCE_SELECT = """
    SELECT s.*, a.provider, a.auth_type, a.status AS account_status, a.label AS account_label,
           (SELECT COUNT(*) FROM event e WHERE e.source_id = s.id) AS event_count
    FROM calendar_source s JOIN account a ON a.id = s.account_id
"""


# Accounts openCal signs in to, which can write when a calendar is marked writable.
WRITABLE = {("proton", "password"), ("microsoft", "oauth"), ("icloud", "token")}
SERVICE_LABELS = {"proton": "Proton", "microsoft": "Outlook", "icloud": "iCloud"}


def can_write(row: sqlite3.Row) -> bool:
    return (row["provider"], row["auth_type"]) in WRITABLE


def source_label(row: sqlite3.Row) -> str:
    if row["provider"] in SERVICE_LABELS and row["auth_type"] not in ("share_link", "file"):
        return SERVICE_LABELS[row["provider"]]
    return "Imported file" if row["auth_type"] == "file" else "Share link"


def public_source(row: sqlite3.Row) -> dict:
    """A source as the API returns it. Never the link or remote id."""
    return {
        "id": row["id"],
        "name": row["name"],
        "person_id": row["person_id"],
        "account_id": row["account_id"],
        "provider": row["provider"],
        "color_override": row["color_override"],
        "enabled": bool(row["enabled"]),
        "writable": bool(row["writable"]),
        "can_write": can_write(row),
        "source_label": source_label(row),
        "account_status": row["account_status"],
        "imported_at": row["imported_at"],
        "last_synced_at": row["last_synced_at"],
        "last_error": row["last_error"],
        "event_count": row["event_count"],
    }


def list_source_rows(conn: sqlite3.Connection, enabled_only: bool = False) -> list[sqlite3.Row]:
    where = " WHERE s.enabled = 1" if enabled_only else ""
    return conn.execute(SOURCE_SELECT + where + " ORDER BY s.id").fetchall()


def get_source_row(conn: sqlite3.Connection, source_id: int) -> sqlite3.Row | None:
    return conn.execute(SOURCE_SELECT + " WHERE s.id = ?", (source_id,)).fetchone()


def insert_source(conn: sqlite3.Connection, account_id: int, person_id: int | None, name: str, remote_ref: str) -> int:
    return conn.execute(
        "INSERT INTO calendar_source (account_id, person_id, name, remote_ref) VALUES (?, ?, ?, ?)",
        (account_id, person_id, name, remote_ref),
    ).lastrowid


def update_source(conn: sqlite3.Connection, source_id: int, changes: dict) -> None:
    allowed = {
        k: v for k, v in changes.items()
        if k in {"name", "person_id", "color_override", "enabled", "writable", "remote_ref", "imported_at", "sync_key"}
    }
    for flag in ("enabled", "writable"):
        if flag in allowed:
            allowed[flag] = int(bool(allowed[flag]))
    if allowed:
        sets = ", ".join(f"{k} = ?" for k in allowed)
        conn.execute(f"UPDATE calendar_source SET {sets} WHERE id = ?", (*allowed.values(), source_id))


def delete_source(conn: sqlite3.Connection, source_id: int) -> bool:
    return conn.execute("DELETE FROM calendar_source WHERE id = ?", (source_id,)).rowcount > 0


def mark_synced(conn: sqlite3.Connection, source_id: int, at: str, sync_key: str | None, error: str | None) -> None:
    if error is None:
        conn.execute(
            "UPDATE calendar_source SET last_synced_at = ?, sync_key = COALESCE(?, sync_key), last_error = NULL WHERE id = ?",
            (at, sync_key, source_id),
        )
    else:
        conn.execute("UPDATE calendar_source SET last_error = ? WHERE id = ?", (error, source_id))


# ---------------------------------------------------------------- events

def replace_events(conn: sqlite3.Connection, source_id: int, occurrences: Iterable[Occurrence]) -> None:
    conn.execute("DELETE FROM event WHERE source_id = ?", (source_id,))
    conn.executemany(
        """INSERT INTO event (source_id, uid, recurrence_id, remote_id, title, location, description,
                              all_day, starts_at, ends_at, range_start, range_end)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        [
            (source_id, o.uid, o.recurrence_id, o.remote_id, o.title, o.location, o.description,
             int(o.all_day), o.starts_at, o.ends_at, o.range_start, o.range_end)
            for o in occurrences
        ],
    )


EVENT_SELECT = """
    SELECT e.*, s.person_id, s.writable, COALESCE(s.color_override, p.color) AS color
    FROM event e
    JOIN calendar_source s ON s.id = e.source_id
    LEFT JOIN person p ON p.id = s.person_id
"""


def public_event(row: sqlite3.Row) -> dict:
    return {
        "id": row["id"],
        "source_id": row["source_id"],
        "person_id": row["person_id"],
        "color": row["color"],
        "tint": row["color"],
        "title": row["title"],
        "location": row["location"],
        "description": row["description"],
        "all_day": bool(row["all_day"]),
        "start": row["starts_at"],
        "end": row["ends_at"],
        "repeating": row["recurrence_id"] is not None,
        "writable": bool(row["writable"]),
    }


def events_between(conn: sqlite3.Connection, start: str, end: str) -> list[dict]:
    rows = conn.execute(
        EVENT_SELECT + " WHERE s.enabled = 1 AND e.range_end > ? AND e.range_start < ? ORDER BY e.range_start, e.title",
        (start, end),
    )
    return [public_event(r) for r in rows]


def search_rows(conn: sqlite3.Connection, start: str | None = None, end: str | None = None) -> list[sqlite3.Row]:
    """Stored events from enabled calendars, with the person's and the calendar's names, in time
    order. With `start` and `end`, only those overlapping that span."""
    sql = (EVENT_SELECT.replace("SELECT e.*,", "SELECT e.*, p.name AS person_name, s.name AS source_name,")
           + " WHERE s.enabled = 1")
    params: tuple = ()
    if start is not None and end is not None:
        sql += " AND e.range_end > ? AND e.range_start < ?"
        params = (start, end)
    return conn.execute(sql + " ORDER BY e.range_start, e.title", params).fetchall()


def get_event_row(conn: sqlite3.Connection, event_id: int) -> sqlite3.Row | None:
    return conn.execute(EVENT_SELECT + " WHERE e.id = ?", (event_id,)).fetchone()


# ---------------------------------------------------------------- sync runs

def start_run(conn: sqlite3.Connection, source_id: int, at: str) -> int:
    return conn.execute("INSERT INTO sync_run (source_id, started_at) VALUES (?, ?)", (source_id, at)).lastrowid


def finish_run(conn: sqlite3.Connection, run_id: int, at: str, status: str, message: str | None) -> None:
    conn.execute(
        "UPDATE sync_run SET finished_at = ?, status = ?, message = ? WHERE id = ?", (at, status, message, run_id)
    )
    source_id = conn.execute("SELECT source_id FROM sync_run WHERE id = ?", (run_id,)).fetchone()[0]
    conn.execute(
        """DELETE FROM sync_run WHERE source_id = ? AND id NOT IN
           (SELECT id FROM sync_run WHERE source_id = ? ORDER BY id DESC LIMIT ?)""",
        (source_id, source_id, RUNS_KEPT),
    )


def recent_runs(conn: sqlite3.Connection, source_id: int | None, limit: int = 50) -> list[dict]:
    if source_id is None:
        rows = conn.execute("SELECT * FROM sync_run ORDER BY id DESC LIMIT ?", (limit,))
    else:
        rows = conn.execute("SELECT * FROM sync_run WHERE source_id = ? ORDER BY id DESC LIMIT ?", (source_id, limit))
    return [dict(r) for r in rows]
