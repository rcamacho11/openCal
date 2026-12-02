"""Tests for providers/share_link.py, with HTTP mocked by respx."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable

import httpx
import pytest
import respx

from opencal.providers.base import ProviderError, Source
from opencal.providers.share_link import GOOGLE_NOT_PUBLIC, ShareLinkProvider, normalize_link

# Shaped like a Proton share link: the query carries the decryption key.
LINK = (
    "https://calendar.proton.me/api/calendar/v1/url/AbC123secretId/calendar.ics"
    "?CacheKey=cAcHeKeY456&PassphraseKey=pAsSpHrAsE789"
)
ICS = b"BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR\r\n"


def fetch(link: str = LINK, **options) -> bytes:
    async def run() -> bytes:
        async with httpx.AsyncClient() as client:
            return await ShareLinkProvider(client, **options).fetch(Source(1, link))

    return asyncio.run(run())


def failure(**options) -> ProviderError:
    with pytest.raises(ProviderError) as caught:
        fetch(**options)
    return caught.value


@respx.mock
def test_success_returns_the_body() -> None:
    respx.get(LINK).respond(200, content=ICS)
    assert fetch() == ICS


@respx.mock
def test_webcal_link_is_fetched_over_https() -> None:
    respx.get(LINK).respond(200, content=ICS)
    assert fetch("webcal://" + LINK.removeprefix("https://")) == ICS


def test_normalize_link_rejects_other_schemes() -> None:
    with pytest.raises(ValueError):
        normalize_link("file:///etc/passwd")


def test_demo_link_needs_no_network() -> None:
    assert b"BEGIN:VCALENDAR" in fetch("demo:")


@respx.mock
def test_404_gives_the_status() -> None:
    respx.get(LINK).respond(404)
    assert str(failure()) == "Calendar server answered HTTP 404"


@respx.mock
def test_timeout() -> None:
    respx.get(LINK).mock(side_effect=httpx.ReadTimeout("timed out"))
    assert str(failure()) == "Timed out fetching the calendar"


@respx.mock
def test_slow_server_hits_the_overall_timeout() -> None:
    async def slow(request: httpx.Request) -> httpx.Response:
        await asyncio.sleep(1)
        return httpx.Response(200, content=ICS)

    respx.get(LINK).mock(side_effect=slow)
    assert str(failure(timeout=0.05)) == "Timed out fetching the calendar"


@respx.mock
def test_too_large_by_content_length() -> None:
    respx.get(LINK).respond(200, content=b"x" * 2048)
    assert str(failure(max_bytes=1024)).startswith("The calendar is larger than")


@respx.mock
def test_too_large_while_streaming() -> None:
    # No Content-Length header, so the limit is enforced on the bytes read.
    async def chunks():
        for _ in range(4):
            yield b"x" * 512

    respx.get(LINK).respond(200, content=chunks())
    assert str(failure(max_bytes=1024)).startswith("The calendar is larger than")


@respx.mock
def test_exactly_at_the_limit_is_allowed() -> None:
    respx.get(LINK).respond(200, content=b"x" * 1024)
    assert fetch(max_bytes=1024) == b"x" * 1024


# Every way a fetch can fail, each set up against the same secret link.
def _status(code: int) -> Callable[[], None]:
    return lambda: respx.get(LINK).respond(code)


def _raises(exc: Exception) -> Callable[[], None]:
    return lambda: respx.get(LINK).mock(side_effect=exc)


def _too_large() -> None:
    respx.get(LINK).respond(200, content=b"x" * 5000)


def _redirect_to_404() -> None:
    target = LINK.replace("calendar.ics", "moved.ics")
    respx.get(LINK).respond(302, headers={"Location": target})
    respx.get(target).respond(404)


def _request() -> httpx.Request:
    return httpx.Request("GET", LINK)


FAILURES = {
    "404": _status(404),
    "500": _status(500),
    "redirect then 404": _redirect_to_404,
    "too large": _too_large,
    "timeout": _raises(httpx.ConnectTimeout(f"timed out {LINK}", request=_request())),
    "connect error": _raises(httpx.ConnectError(f"cannot reach {LINK}", request=_request())),
    "protocol error": _raises(httpx.RemoteProtocolError(f"bad reply from {LINK}", request=_request())),
    "invalid url": _raises(httpx.InvalidURL(f"invalid {LINK}")),
    "unexpected error": _raises(RuntimeError(f"surprise {LINK}")),
}

SECRET_PARTS = ["AbC123secretId", "cAcHeKeY456", "pAsSpHrAsE789", "calendar.proton.me/api"]


@pytest.mark.parametrize("setup", FAILURES.values(), ids=FAILURES.keys())
def test_no_message_contains_the_link(setup, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    with respx.mock:
        setup()
        error = failure(max_bytes=1024)

    # The message, the repr, any chained exception and anything logged.
    texts = [str(error), repr(error), repr(error.__cause__), repr(error.__context__), caplog.text]
    for text in texts:
        for part in SECRET_PARTS:
            assert part not in text
    assert error.__cause__ is None
    assert error.__context__ is None


def test_invalid_saved_link_message_does_not_echo_it() -> None:
    error = failure(link="ftp://AbC123secretId.example/cal.ics")
    assert "AbC123secretId" not in str(error)


def test_source_repr_hides_the_link() -> None:
    assert "AbC123secretId" not in repr(Source(1, LINK))


GOOGLE_PUBLIC = "https://calendar.google.com/calendar/ical/abc123secret%40group.calendar.google.com/public/basic.ics"


@respx.mock
def test_a_google_public_address_for_a_private_calendar_says_so() -> None:
    """Google answers 404 to the public address of a calendar that isn't public (issue #71)."""
    respx.get(GOOGLE_PUBLIC).respond(404, text="<html>Not Found</html>")
    message = str(failure(link=GOOGLE_PUBLIC))
    assert message == GOOGLE_NOT_PUBLIC
    assert "abc123secret" not in message


def test_outlooks_html_link_becomes_its_ics_link() -> None:
    """Outlook publishes a web page and a calendar at the same address, ending .html and .ics."""
    base = "https://outlook.live.com/owa/calendar/00000000-0000-0000-0000-000000000000/AbCsecret/cid-1234/calendar"
    assert normalize_link(base + ".html") == base + ".ics"
    work = "https://outlook.office365.com/owa/calendar/abc@example.com/AbCsecret/calendar"
    assert normalize_link(work + ".html") == work + ".ics"
    assert normalize_link("https://example.com/calendar.html") == "https://example.com/calendar.html"
