"""Proton sign-in, reading and writing, end to end against the fake Proton (FR-15, FR-16, FR-17, FR-30)."""

from __future__ import annotations

import logging
import sqlite3
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient

from opencal.config import Config

PASSWORD = "correct horse battery"


def _week() -> tuple[str, str]:
    now = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    return now.strftime("%Y-%m-%dT%H:%M:%SZ"), (now + timedelta(days=7)).strftime("%Y-%m-%dT%H:%M:%SZ")


def _ics_time(days: int, hour: int) -> str:
    moment = datetime.now(timezone.utc).replace(hour=hour, minute=0, second=0, microsecond=0) + timedelta(days=days)
    return moment.strftime("%Y%m%dT%H%M%SZ")


def _api_time(days: int, hour: int) -> str:
    moment = datetime.now(timezone.utc).replace(hour=hour, minute=0, second=0, microsecond=0) + timedelta(days=days)
    return moment.strftime("%Y-%m-%dT%H:%M:%SZ")


def sign_in(client: TestClient, password: str = PASSWORD) -> dict:
    return client.post("/api/accounts/proton/connect", json={"username": "family@proton.me", "password": password})


def add_calendar(client: TestClient, writable: bool = True) -> dict:
    account_id = sign_in(client).json()["account_id"]
    source = client.post("/api/sources", json={"account_id": account_id, "calendar_id": "cal1"}).json()
    if writable:
        source = client.patch(f"/api/sources/{source['id']}", json={"writable": True}).json()
    return source


def events(client: TestClient) -> list[dict]:
    start, end = _week()
    return client.get("/api/events", params={"start": start, "end": end}).json()


# ---------------------------------------------------------------- sign-in

def test_fr30_sign_in_without_2fa(proton_client: TestClient) -> None:
    response = sign_in(proton_client)
    assert response.status_code == 200
    assert response.json()["state"] == "connected"
    accounts = proton_client.get("/api/accounts").json()
    assert [(a["provider"], a["status"]) for a in accounts] == [("proton", "ok")]


def test_fr30_sign_in_with_2fa(proton_client: TestClient, fake_proton) -> None:
    fake_proton.two_fa = True
    first = sign_in(proton_client).json()
    assert first["state"] == "2fa_required" and first["account_id"] is None

    wrong = proton_client.post(f"/api/accounts/proton/connect/{first['attempt_id']}/2fa", json={"code": "000000"})
    assert wrong.status_code == 401

    done = proton_client.post(f"/api/accounts/proton/connect/{first['attempt_id']}/2fa", json={"code": "123456"})
    assert done.json()["state"] == "connected"


def test_wrong_password_is_refused(proton_client: TestClient) -> None:
    response = sign_in(proton_client, "not it")
    assert response.status_code == 401
    assert proton_client.get("/api/accounts").json() == []


def test_human_check_is_reported_not_bypassed(proton_client: TestClient, fake_proton) -> None:
    fake_proton.verification = True
    assert sign_in(proton_client).json()["state"] == "verification_required"
    assert not any(r.url.path.endswith("/core/v4/auth") for r in fake_proton.requests)


def test_two_password_accounts_need_the_mailbox_password(proton_client: TestClient, fake_proton) -> None:
    fake_proton.password_mode = 2
    response = sign_in(proton_client)
    assert response.status_code == 400
    assert "mailbox" in response.json()["detail"]


def test_expired_2fa_attempt_is_refused(proton_client: TestClient) -> None:
    response = proton_client.post("/api/accounts/proton/connect/nope/2fa", json={"code": "123456"})
    assert response.status_code == 400


def test_password_is_never_stored_returned_or_logged(
    proton_client: TestClient, config: Config, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    add_calendar(proton_client)
    bad = proton_client.post("/api/accounts/proton/connect", json={"username": "family@proton.me", "password": 5})
    assert PASSWORD not in bad.text

    raw = config.db_path.read_bytes() + b"".join(
        p.read_bytes() for p in config.db_path.parent.glob("opencal.db*")
    )
    assert PASSWORD.encode() not in raw
    for path in ("/api/accounts", "/api/sources", "/api/sync/runs"):
        assert PASSWORD not in proton_client.get(path).text
    assert PASSWORD not in caplog.text


def test_validation_errors_never_echo_input(proton_client: TestClient) -> None:
    response = proton_client.post("/api/accounts/proton/connect", json={"username": "", "password": "s3cret-value"})
    assert response.status_code == 422
    assert "s3cret-value" not in response.text


# ---------------------------------------------------------------- reading

def test_lists_calendars_with_decrypted_names(proton_client: TestClient) -> None:
    account_id = sign_in(proton_client).json()["account_id"]
    calendars = proton_client.get(f"/api/accounts/{account_id}/calendars").json()
    assert calendars == [{"id": "cal1", "name": "Family", "color": "#2F6FEB"}]


def test_events_are_decrypted_and_synced(proton_client: TestClient, fake_proton) -> None:
    fake_proton.add_event("Dentist", _ics_time(1, 15), _ics_time(1, 16), location="Smile Dental")
    fake_proton.add_event("Swim", _ics_time(0, 17), _ics_time(0, 18), rrule="FREQ=DAILY;COUNT=3")
    source = add_calendar(proton_client, writable=False)

    titles = sorted((e["title"], e["repeating"]) for e in events(proton_client))
    assert ("Dentist", False) in titles
    assert titles.count(("Swim", True)) == 3
    assert source["source_label"] == "Proton" and source["can_write"] is True
    dentist = next(e for e in events(proton_client) if e["title"] == "Dentist")
    assert dentist["location"] == "Smile Dental"


def test_fr17_expired_session_is_refreshed_and_saved(proton_client: TestClient, fake_proton, config: Config) -> None:
    add_calendar(proton_client, writable=False)
    with sqlite3.connect(config.db_path) as conn:
        before = conn.execute("SELECT secret FROM account").fetchone()[0]
    fake_proton.expire_access()
    response = proton_client.get("/api/accounts/1/calendars")
    assert response.status_code == 200
    with sqlite3.connect(config.db_path) as conn:
        after = conn.execute("SELECT secret FROM account").fetchone()[0]
    assert after != before


def test_fr17_revoked_session_shows_reconnect_needed_and_keeps_events(
    proton_client: TestClient, fake_proton
) -> None:
    fake_proton.add_event("Dentist", _ics_time(1, 15), _ics_time(1, 16))
    add_calendar(proton_client, writable=False)
    assert len(events(proton_client)) == 1

    fake_proton.expire_access()
    fake_proton.refresh_revoked = True
    fake_proton.add_event("New", _ics_time(1, 9), _ics_time(1, 10))
    response = proton_client.get("/api/accounts/1/calendars")
    assert response.status_code == 502

    created = proton_client.post("/api/events", json={
        "source_id": 1, "title": "x", "start": _api_time(1, 8), "end": _api_time(1, 9)})
    assert created.status_code == 403  # not writable: refused before Proton is asked

    proton_client.patch("/api/sources/1", json={"writable": True})
    created = proton_client.post("/api/events", json={
        "source_id": 1, "title": "x", "start": _api_time(1, 8), "end": _api_time(1, 9)})
    assert created.status_code == 502
    assert proton_client.get("/api/accounts").json()[0]["status"] == "reconnect_needed"
    assert [e["title"] for e in events(proton_client)] == ["Dentist"]


def test_signing_in_again_clears_reconnect_needed(proton_client: TestClient, fake_proton) -> None:
    add_calendar(proton_client)
    fake_proton.expire_access()
    fake_proton.refresh_revoked = True
    proton_client.post("/api/events", json={"source_id": 1, "title": "x", "start": _api_time(1, 8), "end": _api_time(1, 9)})
    assert proton_client.get("/api/accounts").json()[0]["status"] == "reconnect_needed"

    fake_proton.refresh_revoked = False
    sign_in(proton_client)
    accounts = proton_client.get("/api/accounts").json()
    assert len(accounts) == 1 and accounts[0]["status"] == "ok"


# ---------------------------------------------------------------- writing

def test_fr16_writing_is_off_until_turned_on(proton_client: TestClient, fake_proton) -> None:
    add_calendar(proton_client, writable=False)
    response = proton_client.post("/api/events", json={
        "source_id": 1, "title": "Lunch", "start": _api_time(1, 12), "end": _api_time(1, 13)})
    assert response.status_code == 403
    assert fake_proton.events == {}


def test_fr15_create_is_encrypted_signed_and_synced(proton_client: TestClient, fake_proton) -> None:
    add_calendar(proton_client)
    response = proton_client.post("/api/events", json={
        "source_id": 1, "title": "Lunch with Sam", "start": _api_time(1, 12), "end": _api_time(1, 13),
        "location": "Corner Cafe"})
    assert response.status_code == 201, response.text

    (stored,) = fake_proton.events.values()
    assert "Lunch with Sam" not in str(stored)  # the title only travels encrypted
    assert str(fake_proton.decrypted(stored["ID"])["SUMMARY"]) == "Lunch with Sam"
    shown = events(proton_client)
    assert [(e["title"], e["location"], e["writable"]) for e in shown] == [("Lunch with Sam", "Corner Cafe", True)]


def test_fr15_all_day_event(proton_client: TestClient, fake_proton) -> None:
    add_calendar(proton_client)
    day = (datetime.now(timezone.utc) + timedelta(days=2)).date()
    response = proton_client.post("/api/events", json={
        "source_id": 1, "title": "Trip", "all_day": True, "start": day.isoformat(),
        "end": (day + timedelta(days=1)).isoformat()})
    assert response.status_code == 201, response.text
    (shown,) = events(proton_client)
    assert shown["all_day"] and shown["start"] == day.isoformat()


def test_fr15_edit_replaces_the_event(proton_client: TestClient, fake_proton) -> None:
    fake_proton.add_event("Dentist", _ics_time(1, 15), _ics_time(1, 16))
    add_calendar(proton_client)
    (event,) = events(proton_client)

    response = proton_client.patch(f"/api/events/{event['id']}", json={
        "title": "Dentist (moved)", "start": _api_time(2, 10), "end": _api_time(2, 11)})
    assert response.status_code == 200
    (shown,) = events(proton_client)
    assert shown["title"] == "Dentist (moved)" and shown["start"] == _api_time(2, 10)
    assert len(fake_proton.events) == 1


def test_fr15_edit_one_occurrence_makes_an_exception(proton_client: TestClient, fake_proton) -> None:
    fake_proton.add_event("Swim", _ics_time(0, 17), _ics_time(0, 18), rrule="FREQ=DAILY;COUNT=3")
    add_calendar(proton_client)
    second = [e for e in events(proton_client) if e["title"] == "Swim"][1]

    response = proton_client.patch(f"/api/events/{second['id']}", json={
        "title": "Swim (late)", "start": _api_time(1, 19), "end": _api_time(1, 20), "scope": "this"})
    assert response.status_code == 200
    titles = sorted(e["title"] for e in events(proton_client))
    assert titles == ["Swim", "Swim", "Swim (late)"]


def test_fr15_delete_one_occurrence(proton_client: TestClient, fake_proton) -> None:
    fake_proton.add_event("Swim", _ics_time(0, 17), _ics_time(0, 18), rrule="FREQ=DAILY;COUNT=3")
    add_calendar(proton_client)
    second = [e for e in events(proton_client) if e["title"] == "Swim"][1]

    assert proton_client.delete(f"/api/events/{second['id']}", params={"scope": "this"}).status_code == 204
    assert len(events(proton_client)) == 2


def test_fr15_delete_series(proton_client: TestClient, fake_proton) -> None:
    fake_proton.add_event("Swim", _ics_time(0, 17), _ics_time(0, 18), rrule="FREQ=DAILY;COUNT=3")
    add_calendar(proton_client)
    first = events(proton_client)[0]

    assert proton_client.delete(f"/api/events/{first['id']}").status_code == 204
    assert events(proton_client) == []
    assert fake_proton.events == {}


def test_fr16_failed_write_changes_nothing(proton_client: TestClient, fake_proton) -> None:
    fake_proton.add_event("Dentist", _ics_time(1, 15), _ics_time(1, 16))
    add_calendar(proton_client)
    (event,) = events(proton_client)
    fake_proton.fail_sync = True

    response = proton_client.patch(f"/api/events/{event['id']}", json={
        "title": "Moved", "start": _api_time(2, 10), "end": _api_time(2, 11)})
    assert response.status_code == 502
    assert response.json()["detail"].startswith("Could not save to Proton. Nothing was changed.")
    assert [e["title"] for e in events(proton_client)] == ["Dentist"]


def test_share_links_cannot_be_made_writable(proton_client: TestClient) -> None:
    source = proton_client.post("/api/sources", json={"url": "demo:", "name": "Demo"}).json()
    response = proton_client.patch(f"/api/sources/{source['id']}", json={"writable": True})
    assert response.status_code == 422


def test_bad_event_times_are_refused(proton_client: TestClient) -> None:
    add_calendar(proton_client)
    response = proton_client.post("/api/events", json={
        "source_id": 1, "title": "Backwards", "start": _api_time(1, 12), "end": _api_time(1, 11)})
    assert response.status_code == 422


def test_disconnect_signs_out_and_removes_sources(proton_client: TestClient, fake_proton) -> None:
    fake_proton.add_event("Dentist", _ics_time(1, 15), _ics_time(1, 16))
    add_calendar(proton_client)
    assert proton_client.delete("/api/accounts/1").status_code == 204
    assert fake_proton.access is None
    assert proton_client.get("/api/sources").json() == []
    assert events(proton_client) == []


def test_check_proton_command(fake_proton, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture) -> None:
    import asyncio

    from fake_proton import BASE

    from opencal import check_proton
    from opencal.proton.api import ProtonApi

    fake_proton.two_fa = True
    fake_proton.add_event("Dentist", _ics_time(1, 15), _ics_time(1, 16))
    answers = iter(["family@proton.me", "123456", "1", "y", ""])
    secrets_ = iter([PASSWORD, ""])
    monkeypatch.setattr("builtins.input", lambda prompt="": next(answers))
    monkeypatch.setattr(check_proton.getpass, "getpass", lambda prompt="": next(secrets_))
    monkeypatch.setattr(check_proton, "ProtonApi", lambda client: ProtonApi(fake_proton.client(), base=BASE))

    assert asyncio.run(check_proton.run()) == 0
    out = capsys.readouterr().out
    assert "Dentist" in out and "Deleted the test event." in out and "Signed out" in out
    assert PASSWORD not in out
    assert all("openCal test event" not in str(e) for e in fake_proton.events.values())
    assert fake_proton.access is None
