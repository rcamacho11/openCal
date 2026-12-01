"""Background sync: fetch each calendar's feed and store its occurrences.

Read-only for now. A future Proton provider (logged-in, read/write) plugs in
next to `fetch_ics` without changing storage or the UI.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import sqlite3
from datetime import datetime, time, timedelta, timezone, tzinfo
from pathlib import Path
from urllib.parse import urlsplit

import httpx

from . import db
from .demo import DEMO_URL, demo_ics
from .ics import CalendarParseError, parse_occurrences, utc_iso
from .settings import load_settings, local_tz

log = logging.getLogger("opencal.sync")

PAST_DAYS = 90
FUTURE_DAYS = 400


class SyncError(Exception):
    """A fetch failure with a message that is safe to show (never the URL)."""


def validate_source_url(url: str) -> str:
    url = url.strip()
    if url == DEMO_URL:
        return url
    if url.lower().startswith("webcal://"):
        url = "https://" + url[len("webcal://"):]
    parts = urlsplit(url)
    if parts.scheme not in ("https", "http") or not parts.netloc:
        raise ValueError("Paste the calendar's share link (it starts with https://).")
    return url


async def fetch_ics(client: httpx.AsyncClient, url: str) -> bytes:
    if url == DEMO_URL:
        return demo_ics()
    # Share links embed the decryption key, so error text must never include
    # the URL; httpx puts it in exception messages, hence `from None`.
    try:
        response = await client.get(url)
        response.raise_for_status()
    except httpx.HTTPStatusError as exc:
        raise SyncError(f"Calendar server answered HTTP {exc.response.status_code}") from None
    except httpx.TimeoutException:
        raise SyncError("Timed out fetching the calendar") from None
    except httpx.RequestError as exc:
        raise SyncError(f"Could not reach the calendar server ({type(exc).__name__})") from None
    return response.content


class Syncer:
    def __init__(self, db_path: Path) -> None:
        self.db_path = db_path
        self.version = 0  # bumped whenever displayed events may have changed
        self.running = False
        self.last_run: str | None = None
        self._wake = asyncio.Event()

    def request_sync(self) -> None:
        self._wake.set()

    def bump(self) -> None:
        self.version += 1

    async def run_forever(self) -> None:
        async with httpx.AsyncClient(
            timeout=30, follow_redirects=True, headers={"User-Agent": "opencal"}
        ) as client:
            while True:
                try:
                    await self.sync_all(client)
                except Exception:
                    log.exception("Sync pass failed")
                with db.connect(self.db_path) as conn:
                    minutes = load_settings(conn).refresh_minutes
                try:
                    await asyncio.wait_for(self._wake.wait(), timeout=minutes * 60)
                except TimeoutError:
                    pass
                self._wake.clear()

    async def sync_all(self, client: httpx.AsyncClient) -> None:
        self.running = True
        try:
            with db.connect(self.db_path) as conn:
                calendars = conn.execute(
                    "SELECT id, source_url, sync_key FROM calendars WHERE enabled = 1"
                ).fetchall()
                tz = local_tz(load_settings(conn))
            for calendar in calendars:
                if await self._sync_one(client, calendar, tz):
                    self.bump()
        finally:
            self.running = False
            self.last_run = utc_iso(datetime.now(timezone.utc))

    async def _sync_one(self, client: httpx.AsyncClient, calendar: sqlite3.Row, tz: tzinfo) -> bool:
        cal_id = calendar["id"]
        now = utc_iso(datetime.now(timezone.utc))
        try:
            data = await fetch_ics(client, calendar["source_url"])
            today = datetime.now(tz).date()
            # The expansion window moves daily and depends on the time zone,
            # so those are part of the "has anything changed" key.
            sync_key = hashlib.sha256(data + f"|{today}|{tz}".encode()).hexdigest()
            if sync_key == calendar["sync_key"]:
                with db.connect(self.db_path) as conn:
                    conn.execute(
                        "UPDATE calendars SET last_synced_at = ?, last_error = NULL WHERE id = ?",
                        (now, cal_id),
                    )
                return False
            window_start = datetime.combine(today - timedelta(days=PAST_DAYS), time(), tz)
            window_end = datetime.combine(today + timedelta(days=FUTURE_DAYS), time(), tz)
            occurrences = await asyncio.to_thread(parse_occurrences, data, window_start, window_end, tz)
        except (SyncError, CalendarParseError) as exc:
            message = str(exc) if isinstance(exc, SyncError) else "The calendar data could not be read"
            log.warning("Calendar %s: %s", cal_id, message)
            with db.connect(self.db_path) as conn:
                conn.execute("UPDATE calendars SET last_error = ? WHERE id = ?", (message, cal_id))
            return False

        try:
            with db.connect(self.db_path) as conn:
                conn.execute("DELETE FROM events WHERE calendar_id = ?", (cal_id,))
                conn.executemany(
                    "INSERT INTO events (calendar_id, uid, title, location, description, all_day,"
                    " starts_at, ends_at, range_start, range_end)"
                    " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
                    [
                        (cal_id, o.uid, o.title, o.location, o.description, int(o.all_day),
                         o.starts_at, o.ends_at, o.range_start, o.range_end)
                        for o in occurrences
                    ],
                )
                conn.execute(
                    "UPDATE calendars SET sync_key = ?, last_synced_at = ?, last_error = NULL WHERE id = ?",
                    (sync_key, now, cal_id),
                )
        except sqlite3.IntegrityError:
            return False  # calendar was deleted while we were fetching
        log.info("Calendar %s: stored %d occurrences", cal_id, len(occurrences))
        return True
