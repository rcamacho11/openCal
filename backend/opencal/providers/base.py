"""The interface every calendar provider implements.

A provider turns one calendar source into raw iCalendar bytes. Sync code
only talks to this interface, so a new service (Proton sign-in in version 2)
plugs in without touching parsing, storage or the UI.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field


class ProviderError(Exception):
    """A fetch failure whose message is safe to store and show.

    Providers must never put a URL, token or other secret in the message.
    """


@dataclass(frozen=True)
class Source:
    """What a provider needs to fetch one calendar source.

    `remote_ref` is the decrypted share link or remote id. It is a secret,
    so it is left out of `repr` and never shows up in logs or tracebacks.
    """

    id: int
    remote_ref: str = field(repr=False)


class CalendarProvider(ABC):
    kind: str
    can_write: bool = False

    @abstractmethod
    async def fetch(self, source: Source) -> bytes:
        """Return the source's raw .ics data, or raise `ProviderError`."""
