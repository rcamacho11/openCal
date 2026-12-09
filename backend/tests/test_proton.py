"""Proton sign-in, reading and writing, end to end against the fake Proton (FR-15, FR-16, FR-17, FR-30)."""

from __future__ import annotations

import logging
import sqlite3
from datetime import datetime, timedelta, timezone
from urllib.parse import parse_qs, urlsplit

import httpx
import pytest
from fastapi.testclient import TestClient

from opencal.config import Config
from opencal.main import create_app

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
    assert response.json()["detail"] == "Proton did not accept that username and password."
    assert proton_client.get("/api/accounts").json() == []


def test_right_password_signs_in(proton_client: TestClient) -> None:
    response = sign_in(proton_client)
    assert response.status_code == 200
    assert response.json()["state"] == "connected"
    assert [a["id"] for a in proton_client.get("/api/accounts").json()] == [response.json()["account_id"]]


def _offline_client(config, error: Exception) -> TestClient:
    from fake_proton import BASE

    from opencal.proton.api import ProtonApi

    def refuse(request: httpx.Request) -> httpx.Response:
        raise error

    api = ProtonApi(httpx.AsyncClient(transport=httpx.MockTransport(refuse)), base=BASE)
    return TestClient(create_app(config, proton_api=api))


@pytest.mark.parametrize("error", [httpx.ConnectError("no route"), httpx.ReadError("reset")])
def test_proton_out_of_reach_says_to_check_the_internet(config, error: Exception) -> None:
    """Issue #84: after the installer's Wi-Fi check the computer was offline, and sign-in said
    "Could not reach Proton (ConnectError)", which reads like a code, not a reason."""
    with _offline_client(config, error) as client:
        response = sign_in(client)
    assert response.status_code == 502
    detail = response.json()["detail"]
    assert detail == "openCal couldn't reach Proton. Check that you're online, then try again."
    assert "Error" not in detail


def verify(client: TestClient, attempt_id: str, token: str | None = None):
    body = {"token": token} if token is not None else {}
    return client.post(f"/api/accounts/proton/connect/{attempt_id}/verify", json=body)


def test_human_check_returns_protons_captcha_link(proton_client: TestClient, fake_proton) -> None:
    fake_proton.verification = True
    first = sign_in(proton_client).json()
    assert first["state"] == "verification_required" and first["attempt_id"] and first["account_id"] is None
    url = urlsplit(first["verify_url"])
    assert (url.scheme, url.netloc) == ("https", "verify.proton.me")
    assert parse_qs(url.query) == {"methods": ["captcha"], "token": [fake_proton.hv_token]}
    assert proton_client.get("/api/accounts").json() == []


@pytest.mark.parametrize("asked_at", ["core/v4/auth/info", "core/v4/auth"])
def test_human_check_then_sign_in_with_protons_token(proton_client: TestClient, fake_proton, asked_at: str) -> None:
    fake_proton.verification, fake_proton.verification_at = True, asked_at
    first = sign_in(proton_client).json()
    fake_proton.solve_captcha()

    done = verify(proton_client, first["attempt_id"])
    assert done.status_code == 200 and done.json()["state"] == "connected"
    retried = [r for r in fake_proton.requests if r.headers.get("x-pm-human-verification-token")]
    assert retried and all(r.headers["x-pm-human-verification-token-type"] == "captcha" for r in retried)
    assert [a["status"] for a in proton_client.get("/api/accounts").json()] == ["ok"]


def test_human_check_with_a_pasted_token(proton_client: TestClient, fake_proton) -> None:
    fake_proton.verification = True
    first = sign_in(proton_client).json()
    new_token = fake_proton.solve_captcha(new_token=True)
    assert verify(proton_client, first["attempt_id"], new_token).json()["state"] == "connected"


def test_human_check_not_solved_asks_again(proton_client: TestClient, fake_proton) -> None:
    fake_proton.verification = True
    first = sign_in(proton_client).json()
    again = verify(proton_client, first["attempt_id"]).json()
    assert again["state"] == "verification_required" and again["verify_url"]
    fake_proton.solve_captcha()
    assert verify(proton_client, again["attempt_id"]).json()["state"] == "connected"


def test_human_check_keeps_the_same_attempt_until_solved(proton_client: TestClient, fake_proton) -> None:
    """Found against real Proton (issue #21): a wrong or early verify used up the attempt.

    The person kept the attempt_id they had, so every later try said "expired".
    """
    fake_proton.verification = True
    first = sign_in(proton_client).json()
    again = verify(proton_client, first["attempt_id"], "********").json()
    assert again["state"] == "verification_required" and again["attempt_id"] == first["attempt_id"]
    fake_proton.solve_captcha()
    assert verify(proton_client, first["attempt_id"]).json()["state"] == "connected"


def test_used_up_attempt_says_so(proton_client: TestClient, fake_proton) -> None:
    fake_proton.verification = True
    attempt = sign_in(proton_client).json()["attempt_id"]
    fake_proton.solve_captcha()
    assert verify(proton_client, attempt).json()["state"] == "connected"
    again = verify(proton_client, attempt)
    assert again.status_code == 400 and "already finished" in again.json()["detail"]


def test_docs_verify_example_sends_no_token(proton_client: TestClient) -> None:
    """/docs used to prefill {"token": "********"}, which Proton took as a wrong token."""
    spec = proton_client.get("/openapi.json").json()
    body = spec["paths"]["/api/accounts/proton/connect/{attempt_id}/verify"]["post"]["requestBody"]
    examples = body["content"]["application/json"]["examples"]
    assert [e["value"] for e in examples.values()][0] == {}


def test_human_check_then_2fa(proton_client: TestClient, fake_proton) -> None:
    fake_proton.verification, fake_proton.two_fa = True, True
    first = sign_in(proton_client).json()
    fake_proton.solve_captcha()
    second = verify(proton_client, first["attempt_id"]).json()
    assert second["state"] == "2fa_required"
    done = proton_client.post(f"/api/accounts/proton/connect/{second['attempt_id']}/2fa", json={"code": "123456"})
    assert done.json()["state"] == "connected"


def test_verify_with_an_unknown_or_2fa_attempt_is_refused(proton_client: TestClient, fake_proton) -> None:
    assert verify(proton_client, "nope").status_code == 400
    fake_proton.two_fa = True
    attempt = sign_in(proton_client).json()["attempt_id"]
    assert verify(proton_client, attempt).status_code == 400


def test_2fa_with_a_human_check_attempt_is_refused(proton_client: TestClient, fake_proton) -> None:
    fake_proton.verification = True
    attempt = sign_in(proton_client).json()["attempt_id"]
    response = proton_client.post(f"/api/accounts/proton/connect/{attempt}/2fa", json={"code": "123456"})
    assert response.status_code == 400


def test_human_check_tokens_are_never_logged_or_echoed(
    proton_client: TestClient, fake_proton, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    fake_proton.verification = True
    first = sign_in(proton_client).json()
    wrong = verify(proton_client, first["attempt_id"], "pasted-secret-token")
    assert "pasted-secret-token" not in wrong.text
    fake_proton.solve_captcha()
    verify(proton_client, first["attempt_id"])
    assert fake_proton.hv_token not in caplog.text and "pasted-secret-token" not in caplog.text
    assert PASSWORD not in caplog.text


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
    assert calendars == [{"id": "cal1", "name": "Family", "color": "#2F6FEB", "can_write": True}]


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


ONE_OCCURRENCE = "Proton calendars can only change the whole series from openCal for now."


def test_fr15_edit_one_occurrence_is_refused_before_proton(proton_client: TestClient, fake_proton) -> None:
    """Real Proton refuses a one-off change openCal can't link to its series (issue #21).

    openCal says so plainly instead of trying, and Proton is left untouched.
    """
    fake_proton.add_event("Swim", _ics_time(0, 17), _ics_time(0, 18), rrule="FREQ=DAILY;COUNT=3")
    add_calendar(proton_client)
    second = [e for e in events(proton_client) if e["title"] == "Swim"][1]
    before = dict(fake_proton.events)
    sent = len(fake_proton.requests)

    response = proton_client.patch(f"/api/events/{second['id']}", json={
        "title": "Swim (late)", "start": _api_time(1, 19), "end": _api_time(1, 20), "scope": "this"})
    assert response.status_code == 422 and response.json()["detail"] == ONE_OCCURRENCE
    assert fake_proton.events == before
    assert not [r for r in fake_proton.requests[sent:] if r.url.path.endswith("/events/sync")]
    assert sorted(e["title"] for e in events(proton_client)) == ["Swim", "Swim", "Swim"]


def test_fr15_delete_one_occurrence_is_refused_before_proton(proton_client: TestClient, fake_proton) -> None:
    fake_proton.add_event("Swim", _ics_time(0, 17), _ics_time(0, 18), rrule="FREQ=DAILY;COUNT=3")
    add_calendar(proton_client)
    second = [e for e in events(proton_client) if e["title"] == "Swim"][1]
    before = dict(fake_proton.events)

    response = proton_client.delete(f"/api/events/{second['id']}", params={"scope": "this"})
    assert response.status_code == 422 and response.json()["detail"] == ONE_OCCURRENCE
    assert fake_proton.events == before and len(events(proton_client)) == 3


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
    assert response.json()["detail"].startswith("Could not save the change. Nothing was changed.")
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


def test_check_proton_command_with_human_check(
    fake_proton, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture
) -> None:
    import asyncio

    from fake_proton import BASE

    from opencal import check_proton
    from opencal.proton.api import ProtonApi

    fake_proton.verification = True

    def answer(prompt: str = "") -> str:
        if "press Enter here" in prompt:
            fake_proton.solve_captcha()
            return ""
        return next(answers)

    answers = iter(["family@proton.me", "1", "n"])
    secrets_ = iter([PASSWORD, ""])
    monkeypatch.setattr("builtins.input", answer)
    monkeypatch.setattr(check_proton.getpass, "getpass", lambda prompt="": next(secrets_))
    monkeypatch.setattr(check_proton, "ProtonApi", lambda client: ProtonApi(fake_proton.client(), base=BASE))

    assert asyncio.run(check_proton.run()) == 0
    out = capsys.readouterr().out
    assert "https://verify.proton.me/" in out and "Signed in. Keys unlocked." in out
    assert PASSWORD not in out


def test_check_proton_says_which_request_proton_refused(
    fake_proton, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture
) -> None:
    import asyncio

    import httpx
    from fake_proton import BASE

    from opencal import check_proton
    from opencal.proton.api import ProtonApi

    calendar_id = "Zk3p9QmA7vT2LxR8nB4cW1yH6sD0eF5gJ-uKoPq_Iz=="
    handle = fake_proton.handle

    def refuse_events(request: httpx.Request) -> httpx.Response:
        if request.url.path.endswith("/events") and request.method == "GET":
            return httpx.Response(422, json={"Code": 2000, "Error": "Invalid PageSize"})
        if request.url.path.endswith("/calendar/v1"):
            response = handle(request)
            data = response.json()
            data["Calendars"][0]["ID"] = calendar_id
            return httpx.Response(200, json=data)
        request.url = request.url.copy_with(path=request.url.path.replace(calendar_id, "cal1"))
        return handle(request)

    answers = iter(["family@proton.me", "1"])
    secrets_ = iter([PASSWORD, ""])
    monkeypatch.setattr("builtins.input", lambda prompt="": next(answers))
    monkeypatch.setattr(check_proton.getpass, "getpass", lambda prompt="": next(secrets_))
    monkeypatch.setattr(
        check_proton, "ProtonApi",
        lambda client: ProtonApi(httpx.AsyncClient(transport=httpx.MockTransport(refuse_events)), base=BASE),
    )

    assert asyncio.run(check_proton.run()) == 1
    out = capsys.readouterr().out
    assert "code 2000" in out
    assert "GET calendar/v1/{id}/events" in out and "Invalid PageSize" in out
    assert calendar_id not in out


def test_protons_error_text_stays_out_of_the_message() -> None:
    from opencal.proton.api import _message_for

    error = _message_for(2000, 422, {"Code": 2000, "Error": "Invalid PageSize"})
    assert "Invalid PageSize" not in str(error)
    assert error.proton_message == "Invalid PageSize"


def test_event_queries_ask_for_one_view_at_a_time(fake_proton) -> None:
    import asyncio

    from fake_proton import BASE

    from opencal.ics import expansion_window
    from opencal.proton.api import ProtonApi, Session
    from opencal.proton.calendar import QUERY_WINDOW, query_events

    fake_proton.add_event("Dentist", _ics_time(1, 15), _ics_time(1, 16))
    fake_proton.access, fake_proton.uid = "token", "uid-1"
    start, end = expansion_window(datetime.now(timezone.utc))
    api = ProtonApi(fake_proton.client(), base=BASE)
    found = asyncio.run(query_events(api, Session("uid-1", "token", "r"), "cal1", start, end))
    assert len(found) == 1

    queries = [r.url.params for r in fake_proton.requests if r.url.path.endswith("/events")]
    ranges = sorted({(int(q["Start"]), int(q["End"])) for q in queries})
    assert ranges[0][0] == int(start.timestamp()) and ranges[-1][1] == int(end.timestamp())
    assert all(b - a <= QUERY_WINDOW.total_seconds() for a, b in ranges)
    assert all(ranges[i][1] == ranges[i + 1][0] for i in range(len(ranges) - 1))
    before = {(int(q["Start"]), int(q["End"])) for q in queries if q["Type"] in ("1", "3")}
    assert before == {ranges[0]}
