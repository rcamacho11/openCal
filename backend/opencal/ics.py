"""Turn an iCalendar (.ics) feed into a flat list of event occurrences.

Parsing uses `icalendar`; recurrence expansion (RRULE, EXDATE, moved
instances) uses `recurring-ical-events`. If either falls short for Proton's
feeds, replace the relevant piece here without touching the rest of the app.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone, tzinfo

import icalendar
import recurring_ical_events

# All-day events are dates with no time zone. To find them with a UTC range
# query, pad their bounds by the widest real-world UTC offset; the UI then
# filters by local date exactly.
ALL_DAY_PADDING = timedelta(hours=14)

# FR-12: how far back and ahead a sync stores events.
WINDOW_BACK = timedelta(days=90)
WINDOW_AHEAD = timedelta(days=400)


class CalendarParseError(Exception):
    pass


@dataclass(frozen=True)
class Occurrence:
    uid: str
    title: str
    location: str | None
    description: str | None
    all_day: bool
    starts_at: str
    ends_at: str
    range_start: str
    range_end: str
    recurrence_id: str | None = None  # set for occurrences of a repeating event
    remote_id: str | None = None  # the service's own event id, when it gives one


# Set by providers that know the service's id for an event (Proton).
REMOTE_ID_PROPERTY = "X-OPENCAL-REMOTE-ID"


def utc_iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def expansion_window(now: datetime) -> tuple[datetime, datetime]:
    """The span a sync expands: 90 days back to 400 days ahead of `now`."""
    return now - WINDOW_BACK, now + WINDOW_AHEAD


def _aware(dt: datetime, local: tzinfo) -> datetime:
    # "Floating" times (no TZID) mean wall-clock time wherever you are.
    return dt if dt.tzinfo is not None else dt.replace(tzinfo=local)


def _text(component: icalendar.cal.Component, key: str) -> str | None:
    value = component.get(key)
    if value is None:
        return None
    text = str(value).strip()
    return text or None


def parse_occurrences(
    data: bytes | str,
    window_start: datetime,
    window_end: datetime,
    local: tzinfo,
) -> list[Occurrence]:
    try:
        calendar = icalendar.Calendar.from_ical(data)
        components = recurring_ical_events.of(calendar).between(window_start, window_end)
    except Exception as exc:
        raise CalendarParseError(str(exc)[:200]) from exc

    # The expander also tags some single events with RECURRENCE-ID, so
    # "repeating" comes from the source: a repeat rule or one-off changes.
    repeating = {
        str(c.get("UID", ""))
        for c in calendar.walk("VEVENT")
        if "RRULE" in c or "RDATE" in c or "RECURRENCE-ID" in c
    }

    occurrences: list[Occurrence] = []
    for event in components:
        if event.name != "VEVENT":
            continue
        if str(event.get("STATUS", "")).upper() == "CANCELLED":
            continue

        start = event.decoded("DTSTART")
        end = event.decoded("DTEND") if "DTEND" in event else None
        if end is None and "DURATION" in event:
            end = start + event.decoded("DURATION")

        if isinstance(start, datetime):
            start_dt = _aware(start, local)
            if isinstance(end, datetime):
                end_dt = _aware(end, local)
            elif isinstance(end, date):
                end_dt = datetime.combine(end, time(), local)
            else:
                end_dt = start_dt
            end_dt = max(end_dt, start_dt)
            starts_at, ends_at = utc_iso(start_dt), utc_iso(end_dt)
            range_start, range_end = starts_at, ends_at
            all_day = False
        else:
            end_date = end.date() if isinstance(end, datetime) else end
            if end_date is None or end_date <= start:
                end_date = start + timedelta(days=1)
            starts_at, ends_at = start.isoformat(), end_date.isoformat()
            range_start = utc_iso(datetime.combine(start, time(), timezone.utc) - ALL_DAY_PADDING)
            range_end = utc_iso(datetime.combine(end_date, time(), timezone.utc) + ALL_DAY_PADDING)
            all_day = True

        recurrence_id = None
        if "RECURRENCE-ID" in event and str(event.get("UID", "")) in repeating:
            original = event.decoded("RECURRENCE-ID")
            recurrence_id = utc_iso(_aware(original, local)) if isinstance(original, datetime) else original.isoformat()

        occurrences.append(
            Occurrence(
                uid=str(event.get("UID", "")),
                # Proton "busy only" share links omit titles.
                title=_text(event, "SUMMARY") or "Busy",
                location=_text(event, "LOCATION"),
                description=_text(event, "DESCRIPTION"),
                all_day=all_day,
                starts_at=starts_at,
                ends_at=ends_at,
                range_start=range_start,
                range_end=range_end,
                recurrence_id=recurrence_id,
                remote_id=_text(event, REMOTE_ID_PROPERTY),
            )
        )

    occurrences.sort(key=lambda o: (o.range_start, o.title))
    return occurrences
