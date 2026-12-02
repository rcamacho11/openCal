"""A built-in demo calendar so the UI can be developed without a Proton link.

`demo_ics()` returns every demo event in one calendar (the `demo:` link).
`demo_ics(person=...)` returns one person's share, which `opencal.seed` uses
to give each demo person their own calendar.
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta

DEMO_URL = "demo:"

# Demo people, in display order: (name, person color key).
DEMO_PEOPLE = (("Ana", "blue"), ("Ben", "green"), ("Sam", "amber"), ("Mia", "purple"))


def _dt(day: date, hour: int, minute: int = 0) -> str:
    return datetime.combine(day, time(hour, minute)).strftime("%Y%m%dT%H%M%S")


def _d(day: date) -> str:
    return day.strftime("%Y%m%d")


def _events(today: date) -> list[tuple]:
    """(person, uid, title, location, DTSTART, DTEND, RRULE or None)."""
    monday = today - timedelta(days=today.weekday())
    series_start = monday - timedelta(weeks=8)

    return [
        # Ana: one-off events this week, a weekly all-day event, a multi-day visit.
        ("Ana", "dentist", "Dentist", "Smile Dental",
         f"DTSTART:{_dt(monday + timedelta(days=2), 10)}",
         f"DTEND:{_dt(monday + timedelta(days=2), 11)}", None),
        ("Ana", "coffee", "Coffee with Alex", "Corner Cafe",
         f"DTSTART:{_dt(today, 11, 30)}", f"DTEND:{_dt(today, 12, 30)}", None),
        ("Ana", "trash", "Trash day", None,
         f"DTSTART;VALUE=DATE:{_d(series_start + timedelta(days=3))}",
         f"DTEND;VALUE=DATE:{_d(series_start + timedelta(days=4))}",
         "RRULE:FREQ=WEEKLY;BYDAY=TH"),
        ("Ana", "grandma", "Grandma visiting", None,
         f"DTSTART;VALUE=DATE:{_d(monday + timedelta(days=4))}",
         f"DTEND;VALUE=DATE:{_d(monday + timedelta(days=7))}", None),
        # Ben: weekday and weekly repeats, a two-day all-day event this week.
        ("Ben", "school", "School drop-off", None,
         f"DTSTART:{_dt(series_start, 8)}", f"DTEND:{_dt(series_start, 8, 30)}",
         "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"),
        ("Ben", "dinner", "Family dinner", None,
         f"DTSTART:{_dt(series_start + timedelta(days=6), 18)}",
         f"DTEND:{_dt(series_start + timedelta(days=6), 19, 30)}",
         "RRULE:FREQ=WEEKLY;BYDAY=SU"),
        ("Ben", "offsite", "Team offsite", "Harbor Hotel",
         f"DTSTART;VALUE=DATE:{_d(monday + timedelta(days=1))}",
         f"DTEND;VALUE=DATE:{_d(monday + timedelta(days=3))}", None),
        # Sam: twice-weekly practice, an all-day trip this week, a yearly birthday.
        ("Sam", "soccer", "Soccer practice", "Riverside Park",
         f"DTSTART:{_dt(series_start + timedelta(days=1), 17, 30)}",
         f"DTEND:{_dt(series_start + timedelta(days=1), 19)}",
         "RRULE:FREQ=WEEKLY;BYDAY=TU,TH"),
        ("Sam", "fieldtrip", "Field trip", "Science Museum",
         f"DTSTART;VALUE=DATE:{_d(monday + timedelta(days=3))}",
         f"DTEND;VALUE=DATE:{_d(monday + timedelta(days=4))}", None),
        ("Sam", "birthday", "Sam's birthday", None,
         f"DTSTART;VALUE=DATE:{_d(today + timedelta(days=10))}",
         f"DTEND;VALUE=DATE:{_d(today + timedelta(days=11))}",
         "RRULE:FREQ=YEARLY"),
        # Mia: a lesson every two weeks (always lands this week), an all-day meet.
        ("Mia", "piano", "Piano lesson", None,
         f"DTSTART:{_dt(series_start + timedelta(days=2), 16)}",
         f"DTEND:{_dt(series_start + timedelta(days=2), 16, 45)}",
         "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=WE"),
        ("Mia", "swim", "Swim meet", "Aquatic Center",
         f"DTSTART;VALUE=DATE:{_d(monday + timedelta(days=5))}",
         f"DTEND;VALUE=DATE:{_d(monday + timedelta(days=6))}", None),
    ]


def demo_ics(today: date | None = None, person: str | None = None) -> bytes:
    """The demo calendar, or only `person`'s events when given."""
    today = today or date.today()
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//opencal//demo//EN"]
    for owner, uid, title, location, dtstart, dtend, rrule in _events(today):
        if person is not None and owner != person:
            continue
        lines += ["BEGIN:VEVENT", f"UID:{uid}@opencal.demo", f"DTSTAMP:{_dt(today, 0)}Z",
                  f"SUMMARY:{title}", dtstart, dtend]
        if location:
            lines.append(f"LOCATION:{location}")
        if rrule:
            lines.append(rrule)
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return ("\r\n".join(lines) + "\r\n").encode()
