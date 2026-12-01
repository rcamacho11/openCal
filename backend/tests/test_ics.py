"""Tests for ics.py, run against the .ics files in tests/fixtures/."""

from __future__ import annotations

from pathlib import Path

import icalendar
import pytest

FIXTURES = Path(__file__).parent / "fixtures"
CALENDARS = ["repeats", "all_day", "floating", "dst", "status_title", "window"]


def fixture(name: str) -> bytes:
    return (FIXTURES / f"{name}.ics").read_bytes()


@pytest.mark.parametrize("name", CALENDARS)
def test_fixture_is_a_calendar_with_events(name: str) -> None:
    calendar = icalendar.Calendar.from_ical(fixture(name))
    assert calendar.walk("VEVENT")


def test_garbage_fixture_is_not_a_calendar() -> None:
    with pytest.raises(ValueError):
        icalendar.Calendar.from_ical(fixture("garbage"))
