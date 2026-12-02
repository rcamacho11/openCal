"""Search the stored events for the search bar. See docs/api.md and page 9 of the diagrams.

A query is read as a day ("friday", "dec 24", "12/24/2026", "december 2026"), a time
("3:30", "7pm"), or words. Words must each be found in the title, place, notes, person or
calendar name. "video" (or "video call") finds events with a Zoom, Meet, Teams or similar
link. Only what sync stored is searched, so it works offline. The query is never logged.
"""

from __future__ import annotations

import re
import sqlite3
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, tzinfo

from . import repo
from .ics import utc_iso

MAX_QUERY = 100
UPCOMING_LIMIT = 30
EARLIER_LIMIT = 20

MONTHS = {
    "jan": 1, "january": 1, "feb": 2, "february": 2, "mar": 3, "march": 3, "apr": 4, "april": 4,
    "may": 5, "jun": 6, "june": 6, "jul": 7, "july": 7, "aug": 8, "august": 8,
    "sep": 9, "sept": 9, "september": 9, "oct": 10, "october": 10, "nov": 11, "november": 11,
    "dec": 12, "december": 12,
}
WEEKDAYS = {
    "mon": 0, "monday": 0, "tue": 1, "tues": 1, "tuesday": 1, "wed": 2, "wednesday": 2,
    "thu": 3, "thur": 3, "thurs": 3, "thursday": 3, "fri": 4, "friday": 4,
    "sat": 5, "saturday": 5, "sun": 6, "sunday": 6,
}
RELATIVE = {"today": 0, "tomorrow": 1, "yesterday": -1}

VIDEO_LINK = re.compile(
    r"zoom\.us/|meet\.google\.com/|teams\.microsoft\.com/|teams\.live\.com/|webex\.com/|"
    r"whereby\.com/|meet\.jit\.si/|facetime\.apple\.com/",
    re.IGNORECASE,
)
TIME = re.compile(r"^(\d{1,2})(?::([0-5]\d))?\s*(am|pm|a|p)?$")
NUMERIC_DATE = re.compile(r"^(\d{1,2})/(\d{1,2})(?:/(\d{2}|\d{4}))?$")
ISO_DATE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
YEAR = re.compile(r"^(19|20)\d{2}$")


@dataclass(frozen=True)
class Query:
    """What the search bar asked for. `span` is "day", "month" or "year" when it named a date."""

    day: date | None = None
    span: str | None = None
    minutes: tuple[int, ...] = ()
    words: tuple[str, ...] = ()


def _year(text: str) -> int:
    value = int(text)
    return value + 2000 if value < 100 else value


def _nearest(month: int, day: int, today: date) -> date | None:
    """The date with that month and day closest to today, last year, this year or next."""
    options = []
    for year in (today.year - 1, today.year, today.year + 1):
        try:
            options.append(date(year, month, day))
        except ValueError:
            continue
    return min(options, key=lambda d: abs((d - today).days)) if options else None


def _make(year: int | None, month: int, day: int, today: date) -> date | None:
    if year is None:
        return _nearest(month, day, today)
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _parse_day(text: str, today: date) -> Query | None:
    if text in RELATIVE:
        return Query(day=today + timedelta(days=RELATIVE[text]), span="day")
    if text in WEEKDAYS:
        return Query(day=today + timedelta(days=(WEEKDAYS[text] - today.weekday()) % 7), span="day")
    if YEAR.match(text):
        return Query(day=date(int(text), 1, 1), span="year")
    if m := ISO_DATE.match(text):
        found = _make(int(m[1]), int(m[2]), int(m[3]), today)
        return Query(day=found, span="day") if found else None
    if m := NUMERIC_DATE.match(text):
        found = _make(_year(m[3]) if m[3] else None, int(m[1]), int(m[2]), today)
        return Query(day=found, span="day") if found else None

    parts = text.replace(",", " ").split()
    if len(parts) > 1 and parts[0] in WEEKDAYS:  # "fri dec 4"
        parts = parts[1:]
    if not parts or not any(p in MONTHS for p in parts):
        return None
    month = next(MONTHS[p] for p in parts if p in MONTHS)
    rest = [p for p in parts if p not in MONTHS]
    numbers = [re.sub(r"(st|nd|rd|th)$", "", p) for p in rest]
    if len(numbers) != len(parts) - 1 or not all(n.isdigit() for n in numbers):
        return None
    years = [n for n in numbers if len(n) == 4]
    days = [n for n in numbers if len(n) <= 2]
    if len(years) > 1 or len(days) > 1:
        return None
    year = int(years[0]) if years else None
    if not days:  # "december", "dec 2026"
        if year is None:
            first = _nearest(month, 1, today)
            year = first.year if first else today.year
        return Query(day=date(year, month, 1), span="month")
    found = _make(year, month, int(days[0]), today)
    return Query(day=found, span="day") if found else None


def _parse_time(text: str) -> Query | None:
    m = TIME.match(text)
    if not m or (m[2] is None and m[3] is None):
        return None  # a bare number is a word, not a time
    hour, minute, half = int(m[1]), int(m[2] or 0), m[3]
    if half:
        if not 1 <= hour <= 12:
            return None
        hour = hour % 12 + (12 if half.startswith("p") else 0)
        return Query(minutes=(hour * 60 + minute,))
    if hour > 23:
        return None
    options = [hour * 60 + minute]
    if 1 <= hour <= 11:
        options.append((hour + 12) * 60 + minute)
    return Query(minutes=tuple(options))


def parse(q: str, today: date) -> Query:
    text = " ".join(q.lower().strip().rstrip(".,").split())
    if not text:
        return Query()
    for reader in (lambda t: _parse_day(t, today), _parse_time):
        found = reader(text)
        if found:
            return found
    text = re.sub(r"\bvideo ?calls?\b", "video", text)
    return Query(words=tuple(text.split()))


def is_video(row: sqlite3.Row) -> bool:
    return any(VIDEO_LINK.search(row[k] or "") for k in ("location", "description"))


def _matches(row: sqlite3.Row, words: tuple[str, ...]) -> bool:
    text = " ".join((row[k] or "") for k in ("title", "location", "description", "person_name", "source_name")).lower()
    return all(w in text or (w == "video" and is_video(row)) for w in words)


def _on_day(row: sqlite3.Row, day: date, start: str, end: str) -> bool:
    """All-day ranges are padded for time zones, so check their dates. Timed ones overlap the day."""
    if row["all_day"]:
        return row["starts_at"] <= day.isoformat() < row["ends_at"]
    return row["ends_at"] > start and row["starts_at"] < end


def _starts_at(row: sqlite3.Row, tz: tzinfo) -> int | None:
    if row["all_day"]:
        return None
    start = datetime.fromisoformat(row["starts_at"].replace("Z", "+00:00")).astimezone(tz)
    return start.hour * 60 + start.minute


def _result(row: sqlite3.Row) -> dict:
    return repo.public_event(row) | {"video": is_video(row)}


def search(conn: sqlite3.Connection, q: str, now: datetime, tz: tzinfo) -> dict:
    """`{day, span, events}`. Events come soonest first, then earlier ones newest first."""
    query = parse(q[:MAX_QUERY], now.astimezone(tz).date())
    if query.day:
        events = []
        if query.span == "day":
            start = datetime.combine(query.day, time(), tz)
            end = start + timedelta(days=1)
            rows = repo.search_rows(conn, utc_iso(start), utc_iso(end))
            events = [_result(r) for r in rows if _on_day(r, query.day, utc_iso(start), utc_iso(end))]
        return {"day": query.day.isoformat(), "span": query.span, "events": events}
    if query.minutes:
        rows = [r for r in repo.search_rows(conn) if _starts_at(r, tz) in query.minutes]
    elif query.words:
        rows = [r for r in repo.search_rows(conn) if _matches(r, query.words)]
    else:
        rows = []
    cutoff = utc_iso(now)
    upcoming = [r for r in rows if r["range_end"] > cutoff][:UPCOMING_LIMIT]
    earlier = [r for r in reversed(rows) if r["range_end"] <= cutoff][:EARLIER_LIMIT]
    return {"day": None, "span": None, "events": [_result(r) for r in upcoming + earlier]}
