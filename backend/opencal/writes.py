"""WriteService: add, change and delete events on writable calendars.

The change goes to the calendar service first. Local events only change in
the sync that follows, so the screen always shows what the service holds
(FR-15, FR-16). See diagrams/opencal.drawio, page 8.
"""

from __future__ import annotations

from pathlib import Path

from . import db, repo
from .providers.base import READ_ONLY, EventFields, EventRef, NotSupported, ProviderError, ReconnectNeeded, Scope
from .providers.registry import Providers
from .settings import load_settings
from .sync import Syncer

NOT_SAVED = "Could not save the change. Nothing was changed."


class WriteError(Exception):
    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status
        self.message = message


class WriteService:
    def __init__(self, db_path: Path, providers: Providers, syncer: Syncer) -> None:
        self.db_path = db_path
        self.providers = providers
        self.syncer = syncer

    def _load(self, source_id: int):
        with db.connect(self.db_path) as conn:
            row = repo.get_source_row(conn, source_id)
            if row is None:
                raise WriteError(404, "Calendar not found")
            if not (row["writable"] and repo.can_write(row)):
                raise WriteError(403, READ_ONLY)
            account = repo.get_account_row(conn, row["account_id"])
            settings = load_settings(conn)
        return row, account, settings

    def _event(self, event_id: int) -> tuple[int, EventRef]:
        with db.connect(self.db_path) as conn:
            row = repo.get_event_row(conn, event_id)
        if row is None:
            raise WriteError(404, "Event not found")
        ref = EventRef(
            uid=row["uid"],
            remote_id=row["remote_id"],
            recurrence_id=row["recurrence_id"],
            starts_at=row["starts_at"],
            ends_at=row["ends_at"],
            all_day=bool(row["all_day"]),
        )
        return row["source_id"], ref

    async def _run(self, source_id: int, operation) -> None:
        row, account, settings = self._load(source_id)
        provider = None
        try:
            provider = self.providers.for_source(row, account)
            await operation(provider, self.providers.source(row, settings.timezone))
        except NotSupported as exc:
            raise WriteError(422, str(exc)) from None
        except ReconnectNeeded as exc:
            with db.connect(self.db_path) as conn:
                repo.set_account_status(conn, row["account_id"], "reconnect_needed")
            raise WriteError(502, f"{NOT_SAVED} {exc}") from None
        except ProviderError as exc:
            raise WriteError(502, f"{NOT_SAVED} {exc}") from None
        finally:
            if provider is not None:
                session = self.providers.changed_secret(provider)
                if session:
                    with db.connect(self.db_path) as conn:
                        repo.save_account_secret(conn, row["account_id"], session)
        await self.syncer.sync_source(source_id)

    async def create(self, source_id: int, fields: EventFields) -> None:
        await self._run(source_id, lambda p, s: p.create_event(s, fields))

    async def update(self, event_id: int, fields: EventFields, scope: Scope) -> None:
        source_id, ref = self._event(event_id)
        await self._run(source_id, lambda p, s: p.update_event(s, ref, fields, scope))

    async def delete(self, event_id: int, scope: Scope) -> None:
        source_id, ref = self._event(event_id)
        await self._run(source_id, lambda p, s: p.delete_event(s, ref, scope))
