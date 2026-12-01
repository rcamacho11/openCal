"""Background sync: fetch each calendar's feed and store its occurrences.

Fetching is done by a provider (see `providers/`), so a future Proton
provider (logged-in, read/write) plugs in without changing storage or the UI.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timezone
from pathlib import Path

import httpx

from . import db
from .ics import utc_iso
from .settings import load_settings

log = logging.getLogger("opencal.sync")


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
