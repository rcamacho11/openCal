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


@pytest.mark.parametrize("change", [
    {"theme_mode": "sepia"},
    {"latitude": 91},
    {"longitude": -181},
    {"timezone": "Mars/Olympus"},
    {"week_start": 3},
])
def test_settings_refuse_bad_values_and_keep_the_old_ones(client: TestClient, change: dict) -> None:
    before = client.get("/api/settings").json()
    assert client.put("/api/settings", json=before | change).status_code == 422
    assert client.get("/api/settings").json() == before


# ---------------------------------------------------------------- sources (FR-3, FR-4)

def test_fr3_source_can_be_renamed_and_reassigned(client: TestClient) -> None:
    jo = client.post("/api/people", json={"name": "Jo"}).json()
    sam = client.post("/api/people", json={"name": "Sam"}).json()
    source = client.post("/api/sources", json={"url": LINK, "name": "Old", "person_id": jo["id"]}).json()

    patched = client.patch(f"/api/sources/{source['id']}", json={"name": "Family", "person_id": sam["id"]}).json()
    assert (patched["name"], patched["person_id"]) == ("Family", sam["id"])
    assert client.patch(f"/api/sources/{source['id']}", json={"person_id": 99}).status_code == 422
    assert client.patch("/api/sources/99", json={"name": "x"}).status_code == 404


def test_removing_a_person_unassigns_their_sources(client: TestClient) -> None:
    jo = client.post("/api/people", json={"name": "Jo"}).json()
    client.post("/api/sources", json={"url": LINK, "person_id": jo["id"]})
    client.delete(f"/api/people/{jo['id']}")
    assert client.get("/api/sources").json()[0]["person_id"] is None


def test_share_link_source_cannot_be_made_writable(client: TestClient) -> None:
    source = client.post("/api/sources", json={"url": LINK}).json()
    assert client.patch(f"/api/sources/{source['id']}", json={"writable": True}).status_code == 422


# ---------------------------------------------------------------- the link never comes back out

LINK2 = "webcal://calendar.example.test/feed/XyZhidden.ics?key=0therKey"
SECRET_PARTS = ("AbCsecret", "s3cretKey", "XyZhidden", "0therKey")

# Sign-in routes talk to Proton and never see a share link. test_proton.py covers them.
NOT_SCANNED = {
    ("POST", "/api/accounts/proton/connect"),
    ("POST", "/api/accounts/proton/connect/{attempt_id}/2fa"),
    ("POST", "/api/accounts/proton/connect/{attempt_id}/verify"),
}


@respx.mock
def test_no_response_or_log_line_ever_contains_the_share_link(
    client: TestClient, caplog: pytest.LogCaptureFixture
) -> None:
    """Calls every /api route, including the error paths, and scans every response."""
    caplog.set_level("DEBUG")
    feed = respx.get(LINK)
    feed.respond(200, content=_ics(("Dentist", 1)))
    respx.get(LINK2.replace("webcal://", "https://")).respond(200, content=_ics(("Swim", 2)))

    responses = []
    client.event_hooks["response"].append(lambda r: responses.append(r) or r.read())

    client.get("/api/status")
    client.get("/api/theme")
    settings = client.get("/api/settings").json()
    client.put("/api/settings", json=settings | {"week_start": 1})
    client.put("/api/settings", json=settings | {"timezone": "Mars/Olympus"})

    jo = client.post("/api/people", json={"name": "Jo", "color": "teal"}).json()
    client.patch(f"/api/people/{jo['id']}", json={"name": "Joanna", "sort_order": 3})
    client.get("/api/people")

    source = client.post("/api/sources", json={"url": LINK, "name": "Jo", "person_id": jo["id"]}).json()
    client.post("/api/sources", json={"url": LINK, "person_id": 99})
    client.post("/api/sources", json={"url": LINK, "account_id": 1, "calendar_id": "x"})
    client.post("/api/sources", json={"url": "ftp://calendar.example.test/AbCsecret?key=s3cretKey"})
    client.post("/api/sources", json={"url": {"nested": LINK}})
    _synced(client, source["id"])
    feed.respond(500)
    _sync(client, source["id"])
    feed.respond(200, content=_ics(("Dentist", 1)))

    sid = source["id"]
    client.patch(f"/api/sources/{sid}", json={"name": "Family", "color_override": "rose"})
    client.patch(f"/api/sources/{sid}", json={"enabled": False})
    client.patch(f"/api/sources/{sid}", json={"enabled": True})
    client.patch(f"/api/sources/{sid}", json={"writable": True})
    client.patch(f"/api/sources/{sid}", json={"url": "not a link AbCsecret s3cretKey"})
    client.patch(f"/api/sources/{sid}", json={"url": LINK2})
    _synced(client, sid)
    client.get("/api/sources")

    imported = client.post("/api/sources/import", params={"name": "File"}, content=_ics(("Recital", 3)),
                           headers={"Content-Type": "text/calendar"}).json()
    client.post(f"/api/sources/{imported['id']}/import", content=_ics(("Recital", 4)))
    client.post(f"/api/sources/{sid}/import", content=_ics(("Recital", 4)))
    client.patch(f"/api/sources/{imported['id']}", json={"url": LINK})
    client.get("/api/usb/files")
    client.get("/api/usb/files/0123456789abcdef")
    client.post("/api/sources/import/usb", json={"file_id": "0123456789abcdef", "name": "AbCsecret"})
    client.get("/api/network")
    client.get("/api/wifi/networks")
    client.post("/api/wifi/connect", json={"ssid": "Home", "password": "AbCsecret s3cretKey"})
    client.delete("/api/wifi")

    client.get("/api/places", params={"q": "AbCsecret"})
    client.get("/api/places/5746545")
    client.get("/api/location")
    client.put("/api/location", json={"place_id": 5746545})
    client.put("/api/location", json={"latitude": 1, "longitude": 1, "place_id": 1})
    respx.get("https://ipapi.co/json/").respond(429)
    client.post("/api/location/auto")

    client.post("/api/sync")
    client.get("/api/sync/runs")
    client.get("/api/sync/runs", params={"source_id": sid})

    for q in ("family", "dentist", "friday", "3:30", "video call", "AbCsecret s3cretKey", "AbCsecret" * 20):
        client.get("/api/events/search", params={"q": q})

    event = client.get("/api/events", params=_range()).json()[0]
    when = {"title": "x", "start": "2026-12-01T10:00:00Z", "end": "2026-12-01T11:00:00Z"}
    client.post("/api/events", json={"source_id": sid, **when})
    client.patch(f"/api/events/{event['id']}", json=when)
    client.delete(f"/api/events/{event['id']}")

    # Outlook isn't set up without a client id; iCloud refuses the password.
    client.post("/api/accounts/microsoft/connect")
    client.get("/api/accounts/microsoft/connect/AbCsecret")
    client.delete("/api/accounts/microsoft/connect/AbCsecret")
    respx.route(method="PROPFIND", url="https://caldav.icloud.com/").respond(401)
    client.post("/api/accounts/icloud/connect", json={"apple_id": "jo@icloud.com", "app_password": "AbCsecret s3cretKey"})

    accounts = client.get("/api/accounts").json()
    client.get(f"/api/accounts/{accounts[0]['id']}/calendars")
    client.delete(f"/api/sources/{imported['id']}")
    client.delete(f"/api/people/{jo['id']}")
    for account in accounts:
        client.delete(f"/api/accounts/{account['id']}")

    for response in responses:
        seen = response.text + str(response.headers)
        for part in SECRET_PARTS:
            assert part not in seen, f"{response.request.method} {response.request.url.path} leaked the link"
    for part in SECRET_PARTS:
        assert part not in caplog.text

    called = {(r.request.method, r.request.url.path) for r in responses}
    routes = {(m.upper(), path) for path, ops in client.app.openapi()["paths"].items()
              if path.startswith("/api") for m in ops}
    assert len(routes) > 20
    missed = {(m, p) for m, p in routes - NOT_SCANNED
              if not any(m == cm and route_match(p, cp) for cm, cp in called)}
    assert not missed, f"add these routes to the scan: {sorted(missed)}"


def route_match(template: str, path: str) -> bool:
    from starlette.routing import compile_path

    return compile_path(template)[0].match(path) is not None
