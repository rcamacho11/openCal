"""Search: reading the query, and GET /api/events/search over synced events (docs/api.md)."""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone

import pytest
import respx
from fastapi.testclient import TestClient

from opencal.search import Query, parse

TODAY = date(2026, 12, 1)  # a Tuesday
LINK = "https://calendar.example.test/feed/search.ics?key=s3cretKey"


# ---------------------------------------------------------------- reading the query

@pytest.mark.parametrize("q, day", [
    ("today", date(2026, 12, 1)),
    ("Tomorrow", date(2026, 12, 2)),
    ("yesterday", date(2026, 11, 30)),
    ("friday", date(2026, 12, 4)),
    ("fri", date(2026, 12, 4)),
    ("tuesday", date(2026, 12, 1)),
    ("monday", date(2026, 12, 7)),
    ("dec 24", date(2026, 12, 24)),
    ("December 24th", date(2026, 12, 24)),
    ("24 dec", date(2026, 12, 24)),
    ("fri, dec 4", date(2026, 12, 4)),
    ("feb 1", date(2027, 2, 1)),
    ("nov 3", date(2026, 11, 3)),
    ("12/24", date(2026, 12, 24)),
    ("12/24/2027", date(2027, 12, 24)),
    ("1/5/27", date(2027, 1, 5)),
    ("2026-12-24", date(2026, 12, 24)),
    ("jan 5 2028", date(2028, 1, 5)),
])
def test_a_day_or_date(q: str, day: date) -> None:
    assert parse(q, TODAY) == Query(day=day, span="day")


@pytest.mark.parametrize("q, day, span", [
    ("december", date(2026, 12, 1), "month"),
    ("march", date(2027, 3, 1), "month"),
    ("dec 2027", date(2027, 12, 1), "month"),
    ("2027", date(2027, 1, 1), "year"),
])
def test_a_month_or_year(q: str, day: date, span: str) -> None:
    assert parse(q, TODAY) == Query(day=day, span=span)


@pytest.mark.parametrize("q, minutes", [
    ("3:30", (3 * 60 + 30, 15 * 60 + 30)),
    ("3:30 pm", (15 * 60 + 30,)),
    ("7pm", (19 * 60,)),
    ("12am", (0,)),
    ("12:15", (12 * 60 + 15,)),
    ("18:00", (18 * 60,)),
])
def test_a_time(q: str, minutes: tuple[int, ...]) -> None:
    assert parse(q, TODAY) == Query(minutes=minutes)


@pytest.mark.parametrize("q, words", [
    ("Soccer", ("soccer",)),
    ("  riverside   park ", ("riverside", "park")),
    ("video call", ("video",)),
    ("Video calls with Jordan", ("video", "with", "jordan")),
    ("3", ("3",)),
    ("feb 30", ("feb", "30")),
    ("13/45", ("13/45",)),
    ("25:00", ("25:00",)),
])
def test_words(q: str, words: tuple[str, ...]) -> None:
    assert parse(q, TODAY) == Query(words=words)


def test_nothing_typed() -> None:
    assert parse("   ", TODAY) == Query()


# ---------------------------------------------------------------- the endpoint

def _at(days: int, hour: int, minute: int = 0) -> datetime:
    base = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return base + timedelta(days=days, hours=hour, minutes=minute)


def _ics(*events: tuple) -> bytes:
    """(title, start, place, notes). A date start makes an all-day event."""
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0"]
    for i, (title, start, place, notes) in enumerate(events):
        lines += ["BEGIN:VEVENT", f"UID:{i}@test", "DTSTAMP:20260101T000000Z", f"SUMMARY:{title}"]
        if isinstance(start, datetime):
            lines += [f"DTSTART:{start:%Y%m%dT%H%M%SZ}", f"DTEND:{start + timedelta(hours=1):%Y%m%dT%H%M%SZ}"]
        else:
            lines += [f"DTSTART;VALUE=DATE:{start:%Y%m%d}", f"DTEND;VALUE=DATE:{start + timedelta(days=1):%Y%m%d}"]
        if place:
            lines.append(f"LOCATION:{place}")
        if notes:
            lines.append(f"DESCRIPTION:{notes}")
        lines.append("END:VEVENT")
    lines.append("END:VCALENDAR")
    return ("\r\n".join(lines) + "\r\n").encode()


@pytest.fixture
def synced(client: TestClient) -> TestClient:
    body = client.get("/api/settings").json() | {"timezone": "UTC"}
    assert client.put("/api/settings", json=body).status_code == 200
    in_three = (datetime.now(timezone.utc) + timedelta(days=3)).date()
    feed = _ics(
        ("Soccer practice", _at(1, 15, 30), "Riverside Park", ""),
        ("Soccer practice", _at(8, 15, 30), "Riverside Park", ""),
        ("Soccer game", _at(-2, 14), "Riverside Park", ""),
        ("Team call", _at(2, 10), "", "Join: https://meet.google.com/abc-defg-hij"),
        ("Grandma visiting", in_three, "", ""),
        ("Movie night", _at(3, 19), "", ""),
    )
    with respx.mock:
        respx.get(LINK).respond(200, content=feed)
        leo = client.post("/api/people", json={"name": "Leo", "color": "green"}).json()
        source = client.post("/api/sources", json={"url": LINK, "name": "Leo's activities", "person_id": leo["id"]}).json()
        assert client.portal.call(client.app.state.syncer.sync_source, source["id"]) in ("ok", "unchanged")
    return client


def _titles(client: TestClient, q: str) -> list[str]:
    return [e["title"] for e in client.get("/api/events/search", params={"q": q}).json()["events"]]


def test_words_find_events_coming_up_first_then_earlier(synced: TestClient) -> None:
    answer = synced.get("/api/events/search", params={"q": "soccer"}).json()
    assert answer["day"] is None
    assert [(e["title"], e["start"]) for e in answer["events"]] == [
        ("Soccer practice", f"{_at(1, 15, 30):%Y-%m-%dT%H:%M:%SZ}"),
        ("Soccer practice", f"{_at(8, 15, 30):%Y-%m-%dT%H:%M:%SZ}"),
        ("Soccer game", f"{_at(-2, 14):%Y-%m-%dT%H:%M:%SZ}"),
    ]


def test_words_match_place_person_and_calendar(synced: TestClient) -> None:
    assert _titles(synced, "riverside game") == ["Soccer game"]
    assert len(_titles(synced, "leo")) == 6
    assert len(_titles(synced, "activities")) == 6


def test_video_call_finds_meeting_links(synced: TestClient) -> None:
    events = synced.get("/api/events/search", params={"q": "video call"}).json()["events"]
    assert [(e["title"], e["video"]) for e in events] == [("Team call", True)]


def test_a_time_finds_events_starting_then(synced: TestClient) -> None:
    assert _titles(synced, "3:30") == ["Soccer practice", "Soccer practice"]
    assert _titles(synced, "7pm") == ["Movie night"]


def test_a_day_returns_that_day_and_its_events(synced: TestClient) -> None:
    day = (datetime.now(timezone.utc) + timedelta(days=3)).date()
    answer = synced.get("/api/events/search", params={"q": day.isoformat()}).json()
    assert (answer["day"], answer["span"]) == (day.isoformat(), "day")
    assert [e["title"] for e in answer["events"]] == ["Grandma visiting", "Movie night"]


def test_a_month_returns_only_the_day_to_go_to(synced: TestClient) -> None:
    answer = synced.get("/api/events/search", params={"q": "2030"}).json()
    assert answer == {"day": "2030-01-01", "span": "year", "events": []}


def test_nothing_found_and_nothing_typed(synced: TestClient) -> None:
    assert _titles(synced, "karate") == []
    assert _titles(synced, "") == []


def test_long_queries_are_refused(synced: TestClient) -> None:
    assert synced.get("/api/events/search", params={"q": "x" * 101}).status_code == 422


def test_search_never_returns_the_share_link(synced: TestClient) -> None:
    assert "s3cretKey" not in synced.get("/api/events/search", params={"q": "leo"}).text
