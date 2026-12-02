"""The interface every calendar provider implements.

A provider turns one calendar source into raw iCalendar bytes, and, if it
can write, sends new, changed and deleted events back. Sync and write code
only talk to this interface, so parsing, storage and the UI stay the same
for every service.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Literal

READ_ONLY = "This calendar is read-only"

Scope = Literal["this", "series"]


class ProviderError(Exception):
    """A failure whose message is safe to store and show.

    Providers must never put a URL, token, password or other secret in the message.
    """


class ReconnectNeeded(ProviderError):
    """The account's sign-in stopped working. Its sources keep their last events."""


class NotSupported(ProviderError):
    """openCal can't make this change on this service. Raised before anything is sent."""


@dataclass(frozen=True)
class Source:
    """What a provider needs to reach one calendar source.

    `remote_ref` is the decrypted share link, remote calendar id or file name.
    It may be a secret, so it is left out of `repr` and never shows up in logs
    or tracebacks.
    """

    id: int
    remote_ref: str = field(repr=False)
    timezone: str | None = None  # IANA name for new events, or None for UTC


@dataclass(frozen=True)
class EventFields:
    """An event as the editor sends it. Times follow docs/api.md: UTC or dates."""

    title: str
    start: str
    end: str
    all_day: bool
    location: str | None = None
    description: str | None = None


@dataclass(frozen=True)
class EventRef:
    """Which stored event a write is about."""

    uid: str
    remote_id: str | None
    recurrence_id: str | None  # set for occurrences of a repeating event
    starts_at: str
    ends_at: str
    all_day: bool


class CalendarProvider(ABC):
    kind: str
    can_write: bool = False

    @abstractmethod
    async def fetch(self, source: Source) -> bytes:
        """Return the source's raw .ics data, or raise `ProviderError`."""

    async def create_event(self, source: Source, fields: EventFields) -> None:
        raise ProviderError(READ_ONLY)

    async def update_event(self, source: Source, ref: EventRef, fields: EventFields, scope: Scope) -> None:
        raise ProviderError(READ_ONLY)

    async def delete_event(self, source: Source, ref: EventRef, scope: Scope) -> None:
        raise ProviderError(READ_ONLY)
