"""Tests for theme.py: Auto light/dark from sunrise and sunset (FR-26).

Covers the theme.py cases in docs/testing.md: before sunrise, daytime and
after sunset, the fallback hours with no location, and polar day and night.
Fixed modes are checked too. `now` is always passed in, so nothing depends
on the real clock.
"""

from __future__ import annotations

from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import pytest

from opencal.theme import theme_state

LONDON = (51.5074, -0.1278)
LONDON_TZ = ZoneInfo("Europe/London")
TROMSO = (69.6496, 18.9560)
OSLO_TZ = ZoneInfo("Europe/Oslo")


def _utc(*args: int) -> datetime:
    return datetime(*args, tzinfo=timezone.utc)


def _parse(stamp: str) -> datetime:
    return datetime.strptime(stamp, "%Y-%m-%dT%H:%M:%SZ").replace(tzinfo=timezone.utc)


def _london(now: datetime) -> dict:
    return theme_state("auto", *LONDON, now, LONDON_TZ)


# On 21 June 2026 London's sun rises about 03:43 UTC and sets about 20:21 UTC.

def test_fr26_before_sunrise_is_dark_until_sunrise():
    state = _london(_utc(2026, 6, 21, 2, 0))
    assert state["mode"] == "auto"
    assert state["effective"] == "dark"
    assert state["next_change"] == state["sunrise"]
    assert _utc(2026, 6, 21, 3, 30) < _parse(state["sunrise"]) < _utc(2026, 6, 21, 4, 0)


def test_fr26_daytime_is_light_until_sunset():
    state = _london(_utc(2026, 6, 21, 12, 0))
    assert state["effective"] == "light"
    assert state["next_change"] == state["sunset"]
    assert _utc(2026, 6, 21, 20, 0) < _parse(state["sunset"]) < _utc(2026, 6, 21, 20, 40)


def test_fr26_after_sunset_is_dark_until_tomorrows_sunrise():
    state = _london(_utc(2026, 6, 21, 22, 0))
    assert state["effective"] == "dark"
    next_change = _parse(state["next_change"])
    assert _utc(2026, 6, 22, 3, 30) < next_change < _utc(2026, 6, 22, 4, 0)
    # sunrise and sunset still describe today, not tomorrow
    assert _parse(state["sunrise"]).date() == _utc(2026, 6, 21).date()


def test_fr26_switches_exactly_at_sunrise_and_sunset():
    day = _london(_utc(2026, 6, 21, 12, 0))
    sunrise, sunset = _parse(day["sunrise"]), _parse(day["sunset"])
    assert _london(sunrise)["effective"] == "light"
    assert _london(sunset)["effective"] == "dark"


@pytest.mark.parametrize(
    ("hour", "effective", "next_change"),
    [
        (5, "dark", "2026-06-21T07:00:00Z"),
        (12, "light", "2026-06-21T19:00:00Z"),
        (20, "dark", "2026-06-22T07:00:00Z"),
    ],
)
def test_fr26_no_location_uses_fallback_hours(hour, effective, next_change):
    state = theme_state("auto", None, None, _utc(2026, 6, 21, hour), timezone.utc)
    assert state["effective"] == effective
    assert state["next_change"] == next_change
    assert state["sunrise"] == "2026-06-21T07:00:00Z"
    assert state["sunset"] == "2026-06-21T19:00:00Z"


def test_fr26_half_a_location_uses_fallback_hours():
    state = theme_state("auto", 51.5, None, _utc(2026, 6, 21, 12), timezone.utc)
    assert state["sunrise"] == "2026-06-21T07:00:00Z"


@pytest.mark.parametrize(
    "day",
    [(2026, 6, 21), (2026, 12, 21)],
    ids=["polar_day", "polar_night"],
)
def test_fr26_polar_day_and_night_fall_back_without_error(day):
    # In Tromsø the sun never sets in late June and never rises in late
    # December. astral raises ValueError, so the fixed 07:00 to 19:00 local
    # hours are used instead (Oslo is UTC+2 in June, UTC+1 in December).
    offset = 2 if day[1] == 6 else 1
    state = theme_state("auto", *TROMSO, _utc(*day, 12), OSLO_TZ)
    assert state["effective"] == "light"
    assert state["sunrise"] == f"{day[0]}-{day[1]:02d}-{day[2]:02d}T{7 - offset:02d}:00:00Z"
    assert state["sunset"] == f"{day[0]}-{day[1]:02d}-{day[2]:02d}T{19 - offset:02d}:00:00Z"
    assert state["next_change"] == state["sunset"]


@pytest.mark.parametrize("mode", ["light", "dark"])
def test_fr26_fixed_mode_ignores_the_sun(mode):
    state = theme_state(mode, *LONDON, _utc(2026, 6, 21, 2), LONDON_TZ)
    assert state == {"mode": mode, "effective": mode, "next_change": None}
