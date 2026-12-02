"""Read-only provider for .ics share links (Proton, Google, iCloud, Outlook, others).

A share link is a secret: Proton's links carry the key that decrypts the
calendar. Downloads are capped in time and size so a broken or hostile
server can't hang the sync loop or fill memory.
"""

from __future__ import annotations

import asyncio
import logging
from urllib.parse import urlsplit

import httpx

from ..demo import DEMO_URL, demo_ics
from .base import CalendarProvider, ProviderError, Source

TIMEOUT_SECONDS = 30
MAX_BYTES = 10 * 1024 * 1024  # 10 MB

# Every error message is one of these or built from a status code or an
# exception class name. None of them can carry the link.
INVALID_LINK = "The saved share link is not a valid https or webcal link"
FALLBACK = "Could not fetch the calendar"
# Google answers 404 to a calendar's public address unless the calendar is public. Subscribed
# calendars (sports, holidays) only show that address, so this is easy to paste by mistake.
# The screen knows this exact message and says what to do instead.
GOOGLE_NOT_PUBLIC = "Google says this calendar isn't public"


OUTLOOK_HOSTS = {"outlook.live.com", "outlook.office365.com", "outlook.office.com"}


def is_google_public(link: str) -> bool:
    parts = urlsplit(link)
    return parts.netloc.lower() == "calendar.google.com" and "/public/" in parts.path

# httpx logs every request at INFO with the full URL, which would write share
# links into the app's log. Only its warnings and errors get through.
for _name in ("httpx", "httpcore"):
    logging.getLogger(_name).setLevel(logging.WARNING)


def normalize_link(link: str) -> str:
    """Return the https form of a share link, turning webcal:// into https://."""
    link = link.strip()
    if link == DEMO_URL:
        return link
    if link.lower().startswith("webcal://"):
        link = "https://" + link[len("webcal://"):]
    parts = urlsplit(link)
    if parts.scheme not in ("https", "http") or not parts.netloc:
        raise ValueError("Paste the calendar's share link (it starts with https:// or webcal://).")
    # Outlook's Publish a calendar gives an HTML page and an ICS feed at the same address.
    if parts.netloc.lower() in OUTLOOK_HOSTS and parts.path.endswith("/calendar.html"):
        link = parts._replace(path=parts.path[: -len(".html")] + ".ics").geturl()
    return link


class ShareLinkProvider(CalendarProvider):
    kind = "share_link"
    can_write = False

    def __init__(
        self,
        client: httpx.AsyncClient,
        *,
        timeout: float = TIMEOUT_SECONDS,
        max_bytes: int = MAX_BYTES,
    ) -> None:
        self.client = client
        self.timeout = timeout
        self.max_bytes = max_bytes

    async def fetch(self, source: Source) -> bytes:
        try:
            link = normalize_link(source.remote_ref)
        except ValueError:
            link = None
        if link is None:
            raise ProviderError(INVALID_LINK)
        if link == DEMO_URL:
            return demo_ics()

        # httpx puts the URL in its exception text and on `exc.request`, so
        # no httpx exception may escape. The message is chosen inside the
        # except blocks and raised after them, which also leaves no
        # `__context__` pointing back at the original exception.
        try:
            async with asyncio.timeout(self.timeout):
                return await self._download(link)
        except _TooLarge:
            message = f"The calendar is larger than {self.max_bytes // (1024 * 1024)} MB"
        except (TimeoutError, httpx.TimeoutException):
            message = "Timed out fetching the calendar"
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code in (403, 404) and is_google_public(link):
                message = GOOGLE_NOT_PUBLIC
            else:
                message = f"Calendar server answered HTTP {exc.response.status_code}"
        except httpx.TransportError as exc:
            message = f"Could not reach the calendar server ({type(exc).__name__})"
        except Exception as exc:  # anything else, such as httpx.InvalidURL
            message = f"Could not fetch the calendar ({type(exc).__name__})"
        raise ProviderError(_safe(message, link))

    async def _download(self, link: str) -> bytes:
        async with self.client.stream("GET", link, timeout=self.timeout) as response:
            response.raise_for_status()
            declared = response.headers.get("content-length", "")
            if declared.isdigit() and int(declared) > self.max_bytes:
                raise _TooLarge
            body = bytearray()
            async for chunk in response.aiter_bytes():
                body += chunk
                if len(body) > self.max_bytes:
                    raise _TooLarge
            return bytes(body)


class _TooLarge(Exception):
    pass


def _safe(message: str, link: str) -> str:
    """Last line of defence: drop a message that contains any part of the link."""
    parts = urlsplit(link)
    pieces = (link, parts.netloc + parts.path, parts.path, parts.query, parts.fragment)
    if any(len(piece) > 1 and piece in message for piece in pieces):
        return FALLBACK
    return message
