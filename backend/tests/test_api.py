"""The screen and admin API (docs/api.md), with share links mocked by respx."""

from __future__ import annotations

import sqlite3
from datetime import datetime, timedelta, timezone

import pytest
import respx
from fastapi.testclient import TestClient

from opencal.config import Config

LINK = "https://calendar.example.test/feed/AbCsecret.ics?key=s3cretKey"


def _ics(*events: tuple[str, int]) -> bytes:
    """Timed events `days` from today at 15:00 UTC."""
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0"]
    for title, days in events:
        start = datetime.now(timezone.utc).replace(hour=15, minute=0, second=0, microsecond=0) + timedelta(days=days)
        lines += ["BEGIN:VEVENT", f"UID:{title}@test", "DTSTAMP:20260101T000000Z",
                  f"DTSTART:{start:%Y%m%dT%H%M%SZ}", f"DTEND:{start + timedelta(hours=1):%Y%m%dT%H%M%SZ}",
                  f"SUMMARY:{title}", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return ("\r\n".join(lines) + "\r\n").encode()


def _range(days: int = 7) -> dict:
    start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return {"start": f"{start:%Y-%m-%dT%H:%M:%SZ}", "end": f"{start + timedelta(days=days):%Y-%m-%dT%H:%M:%SZ}"}


def _sync(client: TestClient, source_id: int) -> str:
    return client.portal.call(client.app.state.syncer.sync_source, source_id)


def _synced(client: TestClient, source_id: int) -> None:
    """Make sure the source has synced. The background loop may have got there first."""
    assert _sync(client, source_id) in ("ok", "unchanged")


# ---------------------------------------------------------------- people (FR-2)

def test_fr2_people_add_edit_reorder_remove(client: TestClient) -> None:
    jo = client.post("/api/people", json={"name": "Jo", "color": "purple"}).json()
    sam = client.post("/api/people", json={"name": "Sam"}).json()
    assert (jo["avatar"], jo["sort_order"], sam["sort_order"]) == ("J", 0, 1)

    client.patch(f"/api/people/{jo['id']}", json={"sort_order": 5, "visible": False, "color": "#123456"})
    people = client.get("/api/people").json()
    assert [p["name"] for p in people] == ["Sam", "Jo"]
    assert people[1]["visible"] is False and people[1]["color"] == "#123456"

    assert client.delete(f"/api/people/{jo['id']}").status_code == 204
    assert client.delete(f"/api/people/{jo['id']}").status_code == 404


def test_person_color_must_be_known(client: TestClient) -> None:
    assert client.post("/api/people", json={"name": "Jo", "color": "chartreuse"}).status_code == 422


# ---------------------------------------------------------------- share links (FR-1, FR-3 to FR-6)

@respx.mock
def test_fr1_add_share_link_syncs_and_never_returns_the_link(client: TestClient) -> None:
    respx.get(LINK).respond(200, content=_ics(("Dentist", 1)))
    person = client.post("/api/people", json={"name": "Jo", "color": "teal"}).json()
    source = client.post("/api/sources", json={"url": LINK, "name": "Jo's Proton", "person_id": person["id"]}).json()
    _synced(client, source["id"])

    events = client.get("/api/events", params=_range()).json()
    assert [(e["title"], e["color"], e["person_id"], e["writable"]) for e in events] == [
        ("Dentist", "teal", person["id"], False)]
    for path in ("/api/sources", "/api/accounts", "/api/sync/runs", f"/api/sync/runs?source_id={source['id']}"):
        text = client.get(path).text
        assert "AbCsecret" not in text and "s3cretKey" not in text
    assert source["source_label"] == "Share link"


def test_share_link_is_encrypted_at_rest(client: TestClient, config: Config) -> None:
    client.post("/api/sources", json={"url": LINK})
    with sqlite3.connect(config.db_path) as conn:
        stored = conn.execute("SELECT remote_ref FROM calendar_source").fetchone()[0]
    assert "s3cretKey" not in stored


def test_bad_link_is_refused_without_echo(client: TestClient) -> None:
    response = client.post("/api/sources", json={"url": "ftp://host/s3cretKey"})
    assert response.status_code == 422
    assert "s3cretKey" not in response.text


def test_source_needs_a_link_or_a_proton_calendar(client: TestClient) -> None:
    assert client.post("/api/sources", json={"name": "Nothing"}).status_code == 422


@respx.mock
def test_fr5_turning_a_calendar_off_hides_its_events(client: TestClient) -> None:
    respx.get(LINK).respond(200, content=_ics(("Dentist", 1)))
    source = client.post("/api/sources", json={"url": LINK}).json()
    _synced(client, source["id"])
    client.patch(f"/api/sources/{source['id']}", json={"enabled": False})
    assert client.get("/api/events", params=_range()).json() == []


@respx.mock
def test_fr6_color_override_beats_the_person_color(client: TestClient) -> None:
    respx.get(LINK).respond(200, content=_ics(("Dentist", 1)))
    person = client.post("/api/people", json={"name": "Jo", "color": "teal"}).json()
    source = client.post("/api/sources", json={"url": LINK, "person_id": person["id"]}).json()
    _synced(client, source["id"])
    client.patch(f"/api/sources/{source['id']}", json={"color_override": "rose"})
    assert client.get("/api/events", params=_range()).json()[0]["color"] == "rose"


def test_unknown_person_is_refused(client: TestClient) -> None:
    assert client.post("/api/sources", json={"url": LINK, "person_id": 99}).status_code == 422


@respx.mock
def test_delete_source_removes_its_events(client: TestClient) -> None:
    respx.get(LINK).respond(200, content=_ics(("Dentist", 1)))
    source = client.post("/api/sources", json={"url": LINK}).json()
    _synced(client, source["id"])
    assert client.delete(f"/api/sources/{source['id']}").status_code == 204
    assert client.get("/api/events", params=_range()).json() == []


# ---------------------------------------------------------------- sync (FR-10, FR-13, FR-14)

@respx.mock
def test_fr13_failure_keeps_old_events_and_records_a_safe_message(client: TestClient) -> None:
    route = respx.get(LINK)
    route.respond(200, content=_ics(("Dentist", 1)))
    source = client.post("/api/sources", json={"url": LINK}).json()
    _synced(client, source["id"])

    route.respond(500)
    assert _sync(client, source["id"]) == "failed"
    assert [e["title"] for e in client.get("/api/events", params=_range()).json()] == ["Dentist"]
    (stored,) = client.get("/api/sources").json()
    assert stored["last_error"] == "Calendar server answered HTTP 500"
    runs = client.get("/api/sync/runs", params={"source_id": source["id"]}).json()
    statuses = [r["status"] for r in runs]
    assert statuses[0] == "failed" and "ok" in statuses


@respx.mock
def test_unchanged_data_is_skipped(client: TestClient) -> None:
    respx.get(LINK).respond(200, content=_ics(("Dentist", 1)))
    source = client.post("/api/sources", json={"url": LINK}).json()
    _synced(client, source["id"])
    version = client.get("/api/status").json()["sync_version"]
    assert _sync(client, source["id"]) == "unchanged"
    assert client.get("/api/status").json()["sync_version"] == version


@respx.mock
def test_garbage_feed_fails_with_a_fixed_message(client: TestClient) -> None:
    respx.get(LINK).respond(200, content=b"BEGIN:VCALENDAR\r\nnonsense with private notes")
    source = client.post("/api/sources", json={"url": LINK}).json()
    assert _sync(client, source["id"]) == "failed"
    assert client.get("/api/sources").json()[0]["last_error"] == "The calendar data could not be read"


@respx.mock
def test_only_the_last_200_runs_are_kept(client: TestClient, config: Config) -> None:
    respx.get(LINK).respond(200, content=_ics(("Dentist", 1)))
    source = client.post("/api/sources", json={"url": LINK}).json()
    with sqlite3.connect(config.db_path) as conn:
        conn.executemany("INSERT INTO sync_run (source_id, started_at, status) VALUES (?, 'x', 'ok')",
                         [(source["id"],)] * 205)
    _sync(client, source["id"])
    with sqlite3.connect(config.db_path) as conn:
        assert conn.execute("SELECT COUNT(*) FROM sync_run").fetchone()[0] == 200


def test_fr14_sync_now(client: TestClient) -> None:
    assert client.post("/api/sync").status_code == 202


# ---------------------------------------------------------------- events range

def test_events_range_limit(client: TestClient) -> None:
    assert client.get("/api/events", params=_range(62)).status_code == 200
    assert client.get("/api/events", params=_range(63)).status_code == 400
    assert client.get("/api/events", params={"start": "nope", "end": "nope"}).status_code == 400


def test_demo_calendar_works_offline(client: TestClient) -> None:
    source = client.post("/api/sources", json={"url": "demo:", "name": "Demo"}).json()
    _synced(client, source["id"])
    assert len(client.get("/api/events", params=_range(14)).json()) > 5


# ---------------------------------------------------------------- settings

def test_settings_round_trip(client: TestClient) -> None:
    body = client.get("/api/settings").json() | {"week_start": 1, "refresh_minutes": 10}
    assert client.put("/api/settings", json=body).status_code == 200
    assert client.get("/api/settings").json()["week_start"] == 1


@pytest.mark.parametrize("minutes", [0, 1441])
def test_fr10_refresh_interval_bounds(client: TestClient, minutes: int) -> None:
    body = client.get("/api/settings").json() | {"refresh_minutes": minutes}
    assert client.put("/api/settings", json=body).status_code == 422
