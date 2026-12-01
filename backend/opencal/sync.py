"""Background sync: fetch each calendar's feed and store its occurrences.

Read-only for now. A future Proton provider (logged-in, read/write) plugs in
next to `fetch_ics` without changing storage or the UI.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

import httpx

from . import db
from .demo import DEMO_URL, demo_ics
from .ics import utc_iso
from .settings import load_settings

log = logging.getLogger("opencal.sync")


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
        """One sync pass. Syncing sources on the new tables arrives in build plan step 5."""
        self.last_run = utc_iso(datetime.now(timezone.utc))
