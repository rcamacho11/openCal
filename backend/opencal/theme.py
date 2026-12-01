"""Auto light/dark: light between sunrise and sunset, dark otherwise."""

from __future__ import annotations

from datetime import date, datetime, time, timedelta, tzinfo

from astral import Observer
from astral.sun import sun

from .ics import utc_iso

FALLBACK_SUNRISE = time(7)
FALLBACK_SUNSET = time(19)


def sun_times(day: date, lat: float | None, lon: float | None, tz: tzinfo) -> tuple[datetime, datetime]:
    if lat is not None and lon is not None:
        try:
            times = sun(Observer(latitude=lat, longitude=lon), date=day, tzinfo=tz)
            # Whole seconds, matching what the API reports, so a client that
            # refetches at `next_change` sees the theme already flipped.
            return times["sunrise"].replace(microsecond=0), times["sunset"].replace(microsecond=0)
        except ValueError:
            pass  # polar day/night: the sun doesn't rise or set
    return (
        datetime.combine(day, FALLBACK_SUNRISE, tz),
        datetime.combine(day, FALLBACK_SUNSET, tz),
    )


def theme_state(mode: str, lat: float | None, lon: float | None, now: datetime, tz: tzinfo) -> dict:
    if mode in ("light", "dark"):
        return {"mode": mode, "effective": mode, "next_change": None}

    today = now.astimezone(tz).date()
    sunrise, sunset = sun_times(today, lat, lon, tz)
    if now < sunrise:
        effective, next_change = "dark", sunrise
    elif now < sunset:
        effective, next_change = "light", sunset
    else:
        effective, next_change = "dark", sun_times(today + timedelta(days=1), lat, lon, tz)[0]
    return {
        "mode": "auto",
        "effective": effective,
        "next_change": utc_iso(next_change),
        "sunrise": utc_iso(sunrise),
        "sunset": utc_iso(sunset),
    }
