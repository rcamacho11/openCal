"""Tests for ics.py, run against the .ics files in tests/fixtures/."""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import icalendar
import pytest

from opencal.ics import CalendarParseError, Occurrence, expansion_window, parse_occurrences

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


# FR-11: repeats, EXDATE and moved instances


def test_fr11_weekly_repeat_is_expanded() -> None:
    practice = [o for o in parse("repeats") if o.title.startswith("Soccer practice")]
    # COUNT=6, minus one EXDATE.
    assert len(practice) == 5
    assert {o.uid for o in practice} == {"weekly-soccer-0001@proton.me"}


def test_fr11_exdate_skipped() -> None:
    starts = [o.starts_at for o in parse("repeats")]
    # 19 May 17:00 in New York (EDT) is 21:00 UTC.
    assert "2026-05-19T21:00:00Z" not in starts


def test_fr11_moved_instance_replaces_the_original() -> None:
    occurrences = parse("repeats")
    starts = [o.starts_at for o in occurrences]
    assert "2026-05-26T21:00:00Z" not in starts

    (moved,) = titled(occurrences, "Soccer practice (moved)")
    assert moved.starts_at == "2026-05-27T22:00:00Z"
    assert moved.ends_at == "2026-05-27T23:30:00Z"
    assert moved.location == "Field 1"


def test_fr11_unchanged_instances_keep_the_series_details() -> None:
    regular = titled(parse("repeats"), "Soccer practice")
    assert [o.starts_at for o in regular] == [
        "2026-05-05T21:00:00Z",
        "2026-05-12T21:00:00Z",
        "2026-06-02T21:00:00Z",
        "2026-06-09T21:00:00Z",
    ]
    assert {o.location for o in regular} == {"Field 3"}
    assert {o.ends_at[11:] for o in regular} == {"22:30:00Z"}


# All-day ranges, floating times and time zones across DST


def test_all_day_end_is_exclusive() -> None:
    (holiday,) = titled(parse("all_day"), "School holiday")
    assert holiday.all_day
    assert (holiday.starts_at, holiday.ends_at) == ("2026-06-10", "2026-06-11")


def test_all_day_multi_day_keeps_its_exclusive_end() -> None:
    (trip,) = titled(parse("all_day"), "Camping trip")
    assert (trip.starts_at, trip.ends_at) == ("2026-06-12", "2026-06-15")


def test_all_day_without_an_end_lasts_one_day() -> None:
    (books,) = titled(parse("all_day"), "Library books due")
    assert (books.starts_at, books.ends_at) == ("2026-06-20", "2026-06-21")


def test_all_day_range_is_padded_by_14_hours() -> None:
    (trip,) = titled(parse("all_day"), "Camping trip")
    assert trip.range_start == "2026-06-11T10:00:00Z"
    assert trip.range_end == "2026-06-15T14:00:00Z"


def test_floating_time_uses_the_local_time_zone() -> None:
    (new_york,) = titled(parse("floating", NEW_YORK), "Take vitamins")
    (london,) = titled(parse("floating", ZoneInfo("Europe/London")), "Take vitamins")
    assert not new_york.all_day
    assert new_york.starts_at == "2026-06-10T12:00:00Z"
    assert london.starts_at == "2026-06-10T07:00:00Z"


def test_utc_time_ignores_the_local_time_zone() -> None:
    (call,) = titled(parse("floating", ZoneInfo("Europe/London")), "Video call")
    assert (call.starts_at, call.ends_at) == ("2026-06-10T15:00:00Z", "2026-06-10T16:00:00Z")


def test_repeat_keeps_wall_clock_time_across_spring_dst() -> None:
    start = datetime(2026, 2, 1, tzinfo=timezone.utc)
    end = datetime(2026, 4, 1, tzinfo=timezone.utc)
    lessons = titled(parse_occurrences(fixture("dst"), start, end, NEW_YORK), "Piano lesson")
    # 9:00 in New York: EST (UTC-5) on 1 March, EDT (UTC-4) from 8 March.
    assert [o.starts_at for o in lessons] == [
        "2026-03-01T14:00:00Z",
        "2026-03-08T13:00:00Z",
        "2026-03-15T13:00:00Z",
    ]


def test_repeat_keeps_wall_clock_time_across_autumn_dst() -> None:
    calls = titled(parse("dst"), "Call with grandma")
    # 18:00 in London: BST (UTC+1) until 25 October, then GMT.
    assert [o.starts_at for o in calls] == [
        "2026-10-18T17:00:00Z",
        "2026-10-25T18:00:00Z",
        "2026-11-01T18:00:00Z",
    ]


# Cancelled events, missing titles and garbage input


def test_cancelled_event_is_skipped() -> None:
    uids = {o.uid for o in parse("status_title")}
    assert "cancelled-0001@proton.me" not in uids


def test_cancelled_instance_of_a_repeat_is_skipped() -> None:
    club = titled(parse("status_title"), "Book club")
    assert [o.starts_at for o in club] == [
        "2026-06-01T23:00:00Z",
        "2026-06-15T23:00:00Z",
    ]


def test_missing_title_becomes_busy() -> None:
    (busy,) = [o for o in parse("status_title") if o.uid == "no-title-0002@proton.me"]
    assert busy.title == "Busy"


@pytest.mark.parametrize("data", [fixture("garbage"), b"", "\x00\xff not text"])
def test_garbage_raises_a_parse_error(data) -> None:
    start, end = expansion_window(NOW)
    with pytest.raises(CalendarParseError):
        parse_occurrences(data, start, end, NEW_YORK)
