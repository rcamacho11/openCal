"""One-off check of a real share link: `make check-link`.

Asks for the link without echoing it, fetches it through the same provider
the sync uses, and prints how many events it has and the next 10, so you can
compare them with the calendar app. The link is never printed or logged.
"""

from __future__ import annotations

import asyncio
import getpass
import sys
from datetime import date, datetime, timezone

import httpx
import icalendar

from .ics import CalendarParseError, Occurrence, expansion_window, parse_occurrences
from .providers.base import ProviderError, Source
from .providers.share_link import ShareLinkProvider

UPCOMING = 10


def _local_start(occurrence: Occurrence) -> datetime:
    if occurrence.all_day:
        return datetime.combine(date.fromisoformat(occurrence.starts_at), datetime.min.time()).astimezone()
    return datetime.fromisoformat(occurrence.starts_at.replace("Z", "+00:00")).astimezone()


def _is_upcoming(occurrence: Occurrence, now: datetime) -> bool:
    if occurrence.all_day:
        return date.fromisoformat(occurrence.ends_at) > now.astimezone().date()
    return datetime.fromisoformat(occurrence.ends_at.replace("Z", "+00:00")) > now


def _line(occurrence: Occurrence) -> str:
    start = _local_start(occurrence)
    when = start.strftime("%a %d %b %Y") + ("  all day" if occurrence.all_day else start.strftime("  %H:%M"))
    return f"  {when:<26} {occurrence.title}"


async def _fetch(link: str) -> bytes:
    async with httpx.AsyncClient(follow_redirects=True, headers={"User-Agent": "opencal"}) as client:
        return await ShareLinkProvider(client).fetch(Source(0, link))


def main() -> int:
    link = getpass.getpass("Share link (hidden): ").strip()
    if not link:
        print("No link entered.")
        return 1
    try:
        data = asyncio.run(_fetch(link))
    except ProviderError as exc:
        print(f"Fetch failed: {exc}")
        return 1

    now = datetime.now(timezone.utc)
    local = now.astimezone().tzinfo
    try:
        events = len(icalendar.Calendar.from_ical(data).walk("VEVENT"))
        occurrences = parse_occurrences(data, *expansion_window(now), local)
    except (CalendarParseError, ValueError) as exc:
        print(f"Fetched {len(data):,} bytes, but they did not parse as a calendar ({type(exc).__name__}).")
        return 1

    upcoming = sorted((o for o in occurrences if _is_upcoming(o, now)), key=_local_start)
    print(f"Fetched {len(data):,} bytes.")
    print(f"{events} events in the file, {len(occurrences)} occurrences from 90 days back to 400 days ahead.")
    print(f"Next {min(UPCOMING, len(upcoming))} (local time, {now.astimezone():%Z}):")
    for occurrence in upcoming[:UPCOMING]:
        print(_line(occurrence))
    return 0


if __name__ == "__main__":
    sys.exit(main())
