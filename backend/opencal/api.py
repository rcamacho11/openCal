"""HTTP API used by the Svelte UI."""

from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta, timezone
from urllib.parse import urlsplit

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field

from . import db
from .config import Config
from .demo import DEMO_URL
from .ics import utc_iso
from .settings import Settings, load_settings, local_tz, save_settings
from .sync import Syncer, validate_source_url
from .theme import theme_state

COLOR_PATTERN = r"^#[0-9a-fA-F]{6}$"
MAX_EVENT_RANGE = timedelta(days=62)

CALENDAR_SELECT = (
    "SELECT c.*, (SELECT COUNT(*) FROM events e WHERE e.calendar_id = c.id) AS event_count"
    " FROM calendars c"
)


class CalendarIn(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    url: str = Field(min_length=1, max_length=4000)
    color: str = Field(pattern=COLOR_PATTERN)


class CalendarPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    url: str | None = Field(default=None, min_length=1, max_length=4000)
    color: str | None = Field(default=None, pattern=COLOR_PATTERN)
    enabled: bool | None = None


def describe_source(url: str) -> str:
    if url == DEMO_URL:
        return "Demo calendar"
    return f"{urlsplit(url).hostname or 'unknown host'} (link hidden)"


def calendar_out(row: sqlite3.Row) -> dict:
    # source_url is deliberately left out: the share link is a secret.
    return {
        "id": row["id"],
        "name": row["name"],
        "color": row["color"],
        "enabled": bool(row["enabled"]),
        "source": describe_source(row["source_url"]),
        "last_synced_at": row["last_synced_at"],
        "last_error": row["last_error"],
        "event_count": row["event_count"],
    }


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt


def _checked_url(url: str) -> str:
    try:
        return validate_source_url(url)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None


def build_router(config: Config, syncer: Syncer) -> APIRouter:
    router = APIRouter()

    def connect():
        return db.connect(config.db_path)

    def get_calendar(conn: sqlite3.Connection, cal_id: int) -> sqlite3.Row:
        row = conn.execute(f"{CALENDAR_SELECT} WHERE c.id = ?", (cal_id,)).fetchone()
        if row is None:
            raise HTTPException(status_code=404, detail="Calendar not found")
        return row

    @router.get("/status")
    def status():
        return {"sync_version": syncer.version, "syncing": syncer.running, "last_sync": syncer.last_run}

    @router.get("/events")
    def events(start: datetime, end: datetime):
        start, end = _as_utc(start), _as_utc(end)
        if end <= start:
            raise HTTPException(status_code=400, detail="end must be after start")
        if end - start > MAX_EVENT_RANGE:
            raise HTTPException(status_code=400, detail="Range too large (max 62 days)")
        lo, hi = utc_iso(start), utc_iso(end)
        with connect() as conn:
            rows = conn.execute(
                "SELECT e.id, e.calendar_id, e.title, e.location, e.description, e.all_day,"
                " e.starts_at, e.ends_at, c.color, c.name AS calendar_name"
                " FROM events e JOIN calendars c ON c.id = e.calendar_id"
                " WHERE c.enabled = 1 AND e.range_start < ?"
                # zero-length events have range_end == range_start
                " AND (e.range_end > ? OR e.range_start >= ?)"
                " ORDER BY e.all_day DESC, e.range_start, e.title",
                (hi, lo, lo),
            ).fetchall()
        return [
            {
                "id": r["id"],
                "calendar_id": r["calendar_id"],
                "calendar_name": r["calendar_name"],
                "color": r["color"],
                "title": r["title"],
                "location": r["location"],
                "description": r["description"],
                "all_day": bool(r["all_day"]),
                "start": r["starts_at"],
                "end": r["ends_at"],
            }
            for r in rows
        ]

    @router.get("/calendars")
    def list_calendars():
        with connect() as conn:
            rows = conn.execute(f"{CALENDAR_SELECT} ORDER BY c.id").fetchall()
        return [calendar_out(r) for r in rows]

    @router.post("/calendars", status_code=201)
    def add_calendar(body: CalendarIn):
        url = _checked_url(body.url)
        with connect() as conn:
            cur = conn.execute(
                "INSERT INTO calendars (name, color, source_url) VALUES (?, ?, ?)",
                (body.name.strip(), body.color, url),
            )
            row = get_calendar(conn, cur.lastrowid)
        syncer.request_sync()
        return calendar_out(row)

    @router.patch("/calendars/{cal_id}")
    def update_calendar(cal_id: int, body: CalendarPatch):
        fields = body.model_dump(exclude_unset=True, exclude_none=True)
        updates: dict[str, object] = {}
        if "name" in fields:
            updates["name"] = fields["name"].strip()
        if "color" in fields:
            updates["color"] = fields["color"]
        if "enabled" in fields:
            updates["enabled"] = int(fields["enabled"])
        if "url" in fields:
            updates["source_url"] = _checked_url(fields["url"])
            updates["sync_key"] = None
        with connect() as conn:
            get_calendar(conn, cal_id)
            if updates:
                # Column names come from the fixed set above, never from input.
                assignments = ", ".join(f"{column} = ?" for column in updates)
                conn.execute(f"UPDATE calendars SET {assignments} WHERE id = ?", (*updates.values(), cal_id))
            row = get_calendar(conn, cal_id)
        syncer.bump()
        syncer.request_sync()
        return calendar_out(row)

    @router.delete("/calendars/{cal_id}", status_code=204)
    def delete_calendar(cal_id: int):
        with connect() as conn:
            get_calendar(conn, cal_id)
            conn.execute("DELETE FROM calendars WHERE id = ?", (cal_id,))
        syncer.bump()
        return Response(status_code=204)

    @router.post("/sync", status_code=202)
    def sync_now():
        syncer.request_sync()
        return {"requested": True}

    @router.get("/settings")
    def get_settings() -> Settings:
        with connect() as conn:
            return load_settings(conn)

    @router.put("/settings")
    def put_settings(body: Settings) -> Settings:
        with connect() as conn:
            save_settings(conn, body)
        syncer.request_sync()
        return body

    @router.get("/theme")
    def theme():
        with connect() as conn:
            s = load_settings(conn)
        return theme_state(s.theme_mode, s.latitude, s.longitude, datetime.now(timezone.utc), local_tz(s))

    return router
