"""Tests for ics.py, run against the .ics files in tests/fixtures/."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import icalendar
import pytest

from opencal.ics import Occurrence, expansion_window, parse_occurrences

FIXTURES = Path(__file__).parent / "fixtures"
CALENDARS = ["repeats", "all_day", "floating", "dst", "status_title", "window"]

# A fixed "now" so the 90 and 400 day edges never move.
NOW = datetime(2026, 6, 1, 12, 0, tzinfo=timezone.utc)
NEW_YORK = ZoneInfo("America/New_York")


def fixture(name: str) -> bytes:
    return (FIXTURES / f"{name}.ics").read_bytes()


def parse(name: str, local=NEW_YORK) -> list[Occurrence]:
    start, end = expansion_window(NOW)
    return parse_occurrences(fixture(name), start, end, local)


def titled(occurrences: list[Occurrence], title: str) -> list[Occurrence]:
    return [o for o in occurrences if o.title == title]


@pytest.mark.parametrize("name", CALENDARS)
def test_fixture_is_a_calendar_with_events(name: str) -> None:
    calendar = icalendar.Calendar.from_ical(fixture(name))
    assert calendar.walk("VEVENT")


def test_garbage_fixture_is_not_a_calendar() -> None:
    with pytest.raises(ValueError):
        icalendar.Calendar.from_ical(fixture("garbage"))


# FR-12: 90 days back to 400 days ahead


def test_fr12_window_is_90_days_back_and_400_ahead() -> None:
    start, end = expansion_window(NOW)
    assert start == datetime(2026, 3, 3, 12, 0, tzinfo=timezone.utc)
    assert end == datetime(2027, 7, 6, 12, 0, tzinfo=timezone.utc)


def test_fr12_events_inside_the_window_are_kept() -> None:
    titles = {o.title for o in parse("window")}
    assert "Old but inside" in titles
    assert "Far but inside" in titles


def test_fr12_events_outside_the_window_are_dropped() -> None:
    titles = {o.title for o in parse("window")}
    assert "Too old" not in titles
    assert "Too far" not in titles


def test_fr12_endless_repeat_stops_at_the_window_edges() -> None:
    start, end = expansion_window(NOW)
    daily = titled(parse("window"), "Feed the cat")
    assert daily[0].starts_at == "2026-03-04T07:00:00Z"
    assert daily[-1].starts_at == "2027-07-06T07:00:00Z"
    assert len(daily) == (end - start).days
