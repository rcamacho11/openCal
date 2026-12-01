"""Background sync: fetch each calendar, store its occurrences, log each run.

See docs/backend.md#sync and page 3 of diagrams/opencal.drawio. Network work
happens outside database transactions, and every failure keeps the old
events (FR-13) and stores only a safe message.
"""

from __future__ import annotations

import asyncio
import hashlib
import logging
import traceback
from datetime import datetime, timezone
from pathlib import Path

from . import db, repo
from .ics import CalendarParseError, expansion_window, parse_occurrences, utc_iso
from .providers.base import ProviderError, ReconnectNeeded
from .providers.registry import Providers
from .settings import load_settings, local_tz

log = logging.getLogger("opencal.sync")

PARSE_FAILED = "The calendar data could not be read"
UNEXPECTED = "Sync failed unexpectedly"


def _now() -> str:
    return utc_iso(datetime.now(timezone.utc))


def safe_trace(exc: BaseException | None) -> str:
    """Where an error happened, without its message.

    Messages from libraries can quote a share link, so only exception types
    and stack frames are logged (docs/security.md).
    """
    parts: list[str] = []
    seen: set[int] = set()
    while exc is not None and id(exc) not in seen:
        seen.add(id(exc))
        parts.append(type(exc).__name__ + "\n" + "".join(traceback.format_tb(exc.__traceback__)))
        exc = exc.__cause__ or exc.__context__
    return "\ncaused by ".join(parts)


class Syncer:
    def __init__(self, db_path: Path, providers: Providers | None = None) -> None:
        self.db_path = db_path
        self.providers = providers
        self.version = 0  # bumped whenever displayed events may have changed
        self.running = False
        self.last_run: str | None = None
        self._wake = asyncio.Event()
        self._lock = asyncio.Lock()

    def request_sync(self) -> None:
        self._wake.set()

    def bump(self) -> None:
        self.version += 1

    async def run_forever(self) -> None:
        while True:
            try:
                await self.sync_all()
            except Exception as exc:
                log.error("Sync pass failed: %s", safe_trace(exc))
            with db.connect(self.db_path) as conn:
                minutes = load_settings(conn).refresh_minutes
            try:
                await asyncio.wait_for(self._wake.wait(), timeout=minutes * 60)
            except TimeoutError:
                pass
            self._wake.clear()

    async def sync_all(self) -> None:
        async with self._lock:
            self.running = True
            try:
                with db.connect(self.db_path) as conn:
                    ids = [row["id"] for row in repo.list_source_rows(conn, enabled_only=True)]
                for source_id in ids:
                    await self._sync(source_id)
            finally:
                self.running = False
                self.last_run = _now()

    async def sync_source(self, source_id: int) -> str:
        """Sync one source now and return its run status."""
        async with self._lock:
            return await self._sync(source_id)

    async def _sync(self, source_id: int) -> str:
        if self.providers is None:
            return "failed"
        with db.connect(self.db_path) as conn:
            row = repo.get_source_row(conn, source_id)
            if row is None:
                return "failed"
            account = repo.get_account_row(conn, row["account_id"])
            settings = load_settings(conn)
            run_id = repo.start_run(conn, source_id, _now())

        status, message, provider, reconnect = "failed", None, None, False
        try:
            provider = self.providers.for_source(row, account)
            data = await provider.fetch(self.providers.source(row, settings.timezone))
            tz = local_tz(settings)
            now = datetime.now(timezone.utc)
            key = hashlib.sha256(
                data + now.astimezone(tz).date().isoformat().encode() + str(tz).encode()
            ).hexdigest()
            occurrences = None
            if key != row["sync_key"]:
                occurrences = parse_occurrences(data, *expansion_window(now), tz)
            status = "unchanged" if occurrences is None else "ok"
        except ReconnectNeeded as exc:
            message, reconnect = str(exc), True
        except ProviderError as exc:
            message = str(exc)
        except CalendarParseError:
            message = PARSE_FAILED
        except Exception as exc:
            log.error("Unexpected error syncing source %s: %s", source_id, safe_trace(exc))
            message = UNEXPECTED

        with db.connect(self.db_path) as conn:
            if provider is not None:
                session = self.providers.changed_session(provider)
                if session:
                    repo.save_account_secret(conn, row["account_id"], session)
            if status == "ok":
                repo.replace_events(conn, source_id, occurrences)
            if status != "failed":
                repo.mark_synced(conn, source_id, _now(), key, None)
                if row["account_status"] != "ok":
                    repo.set_account_status(conn, row["account_id"], "ok")
            else:
                repo.mark_synced(conn, source_id, _now(), None, message)
                if reconnect:
                    repo.set_account_status(conn, row["account_id"], "reconnect_needed")
            repo.finish_run(conn, run_id, _now(), status, message)
        if status == "ok":
            self.bump()
        if status == "failed":
            log.warning("Sync of source %s failed: %s", source_id, message)
        return status
