"""Read-only provider for .ics share links (Proton, Google, iCloud, Outlook, others).

A share link is a secret: Proton's links carry the key that decrypts the
calendar. Downloads are capped in time and size so a broken or hostile
server can't hang the sync loop or fill memory.
"""

from __future__ import annotations

import asyncio
from urllib.parse import urlsplit

import httpx

from ..demo import DEMO_URL, demo_ics
from .base import CalendarProvider, ProviderError, Source

TIMEOUT_SECONDS = 30
MAX_BYTES = 10 * 1024 * 1024  # 10 MB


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
        link = normalize_link(source.remote_ref)
        if link == DEMO_URL:
            return demo_ics()
        try:
            async with asyncio.timeout(self.timeout):
                return await self._download(link)
        except (TimeoutError, httpx.TimeoutException):
            raise ProviderError("Timed out fetching the calendar") from None
        except httpx.HTTPStatusError as exc:
            raise ProviderError(f"Calendar server answered HTTP {exc.response.status_code}") from None
        except httpx.RequestError as exc:
            raise ProviderError(f"Could not reach the calendar server ({type(exc).__name__})") from None

    async def _download(self, link: str) -> bytes:
        async with self.client.stream("GET", link, timeout=self.timeout) as response:
            response.raise_for_status()
            declared = response.headers.get("content-length", "")
            if declared.isdigit() and int(declared) > self.max_bytes:
                raise ProviderError(self._too_large())
            body = bytearray()
            async for chunk in response.aiter_bytes():
                body += chunk
                if len(body) > self.max_bytes:
                    raise ProviderError(self._too_large())
            return bytes(body)

    def _too_large(self) -> str:
        return f"The calendar is larger than {self.max_bytes // (1024 * 1024)} MB"
