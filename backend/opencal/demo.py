"""A built-in demo calendar so the UI can be developed without a Proton link.

`python -m opencal.demo` adds it to the database.
"""

from __future__ import annotations

from datetime import date, datetime, time, timedelta

DEMO_URL = "demo:"


def _dt(day: date, hour: int, minute: int = 0) -> str:
    return datetime.combine(day, time(hour, minute)).strftime("%Y%m%dT%H%M%S")


def _d(day: date) -> str:
    return day.strftime("%Y%m%d")


def demo_ics(today: date | None = None) -> bytes:
    today = today or date.today()
    monday = today - timedelta(days=today.weekday())
    series_start = monday - timedelta(weeks=8)

    events = [
        ("school", "School drop-off", None,
         f"DTSTART:{_dt(series_start, 8)}", f"DTEND:{_dt(series_start, 8, 30)}",
         "RRULE:FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"),
        ("soccer", "Soccer practice", "Riverside Park",
         f"DTSTART:{_dt(series_start + timedelta(days=1), 17, 30)}",
         f"DTEND:{_dt(series_start + timedelta(days=1), 19)}",
         "RRULE:FREQ=WEEKLY;BYDAY=TU,TH"),
        ("piano", "Piano lesson", None,
         f"DTSTART:{_dt(series_start + timedelta(days=2), 16)}",
         f"DTEND:{_dt(series_start + timedelta(days=2), 16, 45)}",
         "RRULE:FREQ=WEEKLY;INTERVAL=2;BYDAY=WE"),
        ("dinner", "Family dinner", None,
         f"DTSTART:{_dt(series_start + timedelta(days=6), 18)}",
         f"DTEND:{_dt(series_start + timedelta(days=6), 19, 30)}",
         "RRULE:FREQ=WEEKLY;BYDAY=SU"),
        ("trash", "Trash day", None,
         f"DTSTART;VALUE=DATE:{_d(series_start + timedelta(days=3))}",
         f"DTEND;VALUE=DATE:{_d(series_start + timedelta(days=4))}",
         "RRULE:FREQ=WEEKLY;BYDAY=TH"),
        ("dentist", "Dentist", "Smile Dental",
         f"DTSTART:{_dt(monday + timedelta(days=2), 10)}",
         f"DTEND:{_dt(monday + timedelta(days=2), 11)}", None),
        ("coffee", "Coffee with Alex", "Corner Cafe",
         f"DTSTART:{_dt(today, 11, 30)}", f"DTEND:{_dt(today, 12, 30)}", None),
        ("grandma", "Grandma visiting", None,
         f"DTSTART;VALUE=DATE:{_d(monday + timedelta(days=4))}",
         f"DTEND;VALUE=DATE:{_d(monday + timedelta(days=7))}", None),
        ("birthday", "Sam's birthday", None,
         f"DTSTART;VALUE=DATE:{_d(today + timedelta(days=10))}",
         f"DTEND;VALUE=DATE:{_d(today + timedelta(days=11))}",
         "RRULE:FREQ=YEARLY"),
    ]

    lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//opencal//demo//EN"]
    for uid, title, location, dtstart, dtend, rrule in events:
        lines += ["BEGIN:VEVENT", f"UID:{uid}@opencal.demo", f"DTSTAMP:{_dt(today, 0)}Z",
                  f"SUMMARY:{title}", dtstart, dtend]
        if location:
            lines.append(f"LOCATION:{location}")
        if rrule:
            lines.append(rrule)
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return ("\r\n".join(lines) + "\r\n").encode()


def main() -> None:
    from . import db
    from .config import load_config

    config = load_config()
    db.init_db(config.db_path)
    with db.connect(config.db_path) as conn:
        if conn.execute("SELECT 1 FROM calendars WHERE source_url = ?", (DEMO_URL,)).fetchone():
            print("Demo calendar already present.")
            return
        conn.execute(
            "INSERT INTO calendars(name, color, source_url) VALUES (?, ?, ?)",
            ("Family (demo)", "#3b82f6", DEMO_URL),
        )
    print(f"Added demo calendar to {config.db_path}")


if __name__ == "__main__":
    main()
