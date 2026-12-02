"""Outlook sign-in (device code) and reading and writing through Microsoft Graph, against a fake Microsoft."""

from __future__ import annotations

import asyncio
import json
import time
from dataclasses import replace
from pathlib import Path
from urllib.parse import parse_qs

import httpx
import pytest
from fastapi.testclient import TestClient

from opencal.config import Config
from opencal.main import create_app
from opencal.microsoft import AUTHORITY, GRAPH, MicrosoftTokens
from opencal.network import NetworkService
from opencal.providers.base import EventFields, EventRef, NotSupported, ReconnectNeeded, Source
from opencal.providers.outlook import OutlookProvider, events_to_ics

DEVICE_CODE = "DeViCeCoDe-s3cret"
ACCESS = "AcCeSs-s3cret"
REFRESH = "ReFrEsH-s3cret"
SECRETS = (DEVICE_CODE, ACCESS, REFRESH, "NeW-AcCeSs", "NeW-ReFrEsH")


def _item(id_, subject, start, end, **extra):
    return {"id": id_, "iCalUId": f"uid-{id_}", "subject": subject, "type": "singleInstance",
            "start": {"dateTime": start, "timeZone": "UTC"}, "end": {"dateTime": end, "timeZone": "UTC"},
            "isAllDay": False, "location": {"displayName": ""}, "body": {"content": ""}, **extra}


class FakeMicrosoft:
    """Just enough of login.microsoftonline.com and Graph for openCal."""

    def __init__(self) -> None:
        self.pending = 1  # token polls that answer authorization_pending first
        self.device_error: str | None = None
        self.refresh_error: str | None = None
        self.access = ACCESS
        self.calls: list[tuple[str, str, dict | None]] = []
        self.items = [
            _item("e1", "Dentist", "2026-12-01T17:00:00.0000000", "2026-12-01T18:00:00.0000000"),
            _item("o1", "Swim", "2026-12-02T17:00:00.0000000", "2026-12-02T18:00:00.0000000",
                  type="occurrence", seriesMasterId="m1", originalStart="2026-12-02T17:00:00Z"),
            _item("o2", "Swim late", "2026-12-09T17:30:00.0000000", "2026-12-09T18:00:00.0000000",
                  type="exception", seriesMasterId="m1", originalStart="2026-12-09T17:00:00Z"),
            _item("x1", "Cancelled", "2026-12-03T17:00:00.0000000", "2026-12-03T18:00:00.0000000", isCancelled=True),
            _item("a1", "Holiday", "2026-12-24T00:00:00.0000000", "2026-12-25T00:00:00.0000000", isAllDay=True),
        ]

    def client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(self.handle))

    def handle(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        body = request.content.decode()
        form = {k: v[0] for k, v in parse_qs(body).items()}
        self.calls.append((request.method, url.split("?")[0], json.loads(body) if body.startswith("{") else form))
        if url == f"{AUTHORITY}/devicecode":
            return httpx.Response(200, json={"device_code": DEVICE_CODE, "user_code": "K7PM4XQD",
                                             "verification_uri": "https://microsoft.com/devicelogin",
                                             "interval": 1, "expires_in": 900})
        if url == f"{AUTHORITY}/token":
            if form.get("grant_type") == "refresh_token":
                if self.refresh_error:
                    return httpx.Response(400, json={"error": self.refresh_error})
                self.access = "NeW-AcCeSs"
                return httpx.Response(200, json={"access_token": "NeW-AcCeSs", "refresh_token": "NeW-ReFrEsH",
                                                 "expires_in": 3600})
            assert form["device_code"] == DEVICE_CODE
            if self.device_error:
                return httpx.Response(400, json={"error": self.device_error})
            if self.pending:
                self.pending -= 1
                return httpx.Response(400, json={"error": "authorization_pending"})
            return httpx.Response(200, json={"access_token": ACCESS, "refresh_token": REFRESH, "expires_in": 3600})

        if request.headers.get("Authorization") != f"Bearer {self.access}":
            return httpx.Response(401, json={"error": {"code": "InvalidAuthenticationToken"}})
        path = url.split("?")[0].removeprefix(GRAPH)
        if path == "/me":
            return httpx.Response(200, json={"mail": "alex@outlook.com"})
        if path == "/me/calendars":
            return httpx.Response(200, json={"value": [
                {"id": "cal-1", "name": "Calendar", "hexColor": "#2F6FEB", "canEdit": True},
                {"id": "cal-2", "name": "Holidays", "hexColor": "", "canEdit": False},
            ]})
        if path == "/me/calendars/cal-1/calendarView":
            assert request.headers["Prefer"].startswith('outlook.timezone="UTC"')
            return httpx.Response(200, json={"value": self.items})
        if path == "/me/calendars/cal-2/calendarView":
            return httpx.Response(200, json={"value": []})
        if path == "/me/events/m1" and request.method == "GET":
            return httpx.Response(200, json={"start": {"dateTime": "2026-11-25T17:00:00.0000000", "timeZone": "UTC"},
                                             "end": {"dateTime": "2026-11-25T18:00:00.0000000", "timeZone": "UTC"},
                                             "isAllDay": False})
        if request.method in ("POST", "PATCH"):
            return httpx.Response(201 if request.method == "POST" else 200, json={"id": "new"})
        if request.method == "DELETE":
            return httpx.Response(204)
        return httpx.Response(404)


@pytest.fixture
def fake() -> FakeMicrosoft:
    return FakeMicrosoft()


@pytest.fixture
def outlook_client(config: Config, fake: FakeMicrosoft):
    app = create_app(replace(config, microsoft_client_id="opencal-test"), network=NetworkService(None, None),
                     microsoft_client=fake.client())

    async def quick(_seconds):
        await asyncio.sleep(0)

    app.state.microsoft.sleep = quick
    with TestClient(app) as c:
        yield c


def _wait(client: TestClient, attempt_id: str, state: str = "connected") -> dict:
    deadline = time.time() + 5
    while time.time() < deadline:
        status = client.get(f"/api/accounts/microsoft/connect/{attempt_id}").json()
        if status["state"] != "waiting":
            break
        time.sleep(0.02)
    assert status["state"] == state, status
    return status


def _range():
    return {"start": "2026-11-01T00:00:00Z", "end": "2026-12-31T00:00:00Z"}


def test_signs_in_with_a_code_and_adds_a_writable_calendar(outlook_client: TestClient, fake: FakeMicrosoft,
                                                           config: Config) -> None:
    started = outlook_client.post("/api/accounts/microsoft/connect").json()
    assert started["state"] == "waiting"
    assert started["user_code"] == "K7PM4XQD"
    assert started["verification_uri"] == "https://microsoft.com/devicelogin"

    status = _wait(outlook_client, started["attempt_id"])
    assert status["user_code"] is None
    account_id = status["account_id"]
    account = next(a for a in outlook_client.get("/api/accounts").json() if a["id"] == account_id)
    assert account == {"id": account_id, "provider": "microsoft", "label": "alex@outlook.com",
                       "auth_type": "oauth", "status": "ok"}

    calendars = outlook_client.get(f"/api/accounts/{account_id}/calendars").json()
    assert [(c["name"], c["can_write"]) for c in calendars] == [("Calendar", True), ("Holidays", False)]

    source = outlook_client.post("/api/sources", json={"account_id": account_id, "calendar_id": "cal-1",
                                                       "writable": True}).json()
    assert source["source_label"] == "Outlook"
    assert source["can_write"] and source["writable"]
    read_only = outlook_client.post("/api/sources", json={"account_id": account_id, "calendar_id": "cal-2",
                                                          "writable": True}).json()
    assert not read_only["writable"]

    events = {e["title"]: e for e in outlook_client.get("/api/events", params=_range()).json()}
    assert set(events) == {"Dentist", "Swim", "Swim late", "Holiday"}
    assert events["Swim late"]["start"] == "2026-12-09T17:30:00Z"
    assert events["Swim"]["repeating"] and events["Swim"]["writable"]
    assert events["Holiday"]["all_day"] and events["Holiday"]["start"] == "2026-12-24"

    # Nothing secret is stored in the clear, and the device code is gone.
    raw = Path(config.db_path).read_bytes()
    for secret in SECRETS:
        assert secret.encode() not in raw


def test_the_person_says_no(outlook_client: TestClient, fake: FakeMicrosoft) -> None:
    fake.device_error = "authorization_declined"
    started = outlook_client.post("/api/accounts/microsoft/connect").json()
    _wait(outlook_client, started["attempt_id"], "declined")
    assert outlook_client.get("/api/accounts").json() == []


def test_the_code_expires(outlook_client: TestClient, fake: FakeMicrosoft) -> None:
    fake.device_error = "expired_token"
    started = outlook_client.post("/api/accounts/microsoft/connect").json()
    _wait(outlook_client, started["attempt_id"], "expired")


def test_cancel_ends_the_attempt(outlook_client: TestClient, fake: FakeMicrosoft) -> None:
    fake.pending = 10_000
    started = outlook_client.post("/api/accounts/microsoft/connect").json()
    assert outlook_client.delete(f"/api/accounts/microsoft/connect/{started['attempt_id']}").status_code == 204
    assert outlook_client.get(f"/api/accounts/microsoft/connect/{started['attempt_id']}").status_code == 404


def test_not_set_up_without_a_client_id(client: TestClient) -> None:
    response = client.post("/api/accounts/microsoft/connect")
    assert response.status_code == 503
    assert "isn't set up" in response.json()["detail"]


def test_no_response_shows_a_token(outlook_client: TestClient, fake: FakeMicrosoft) -> None:
    responses = []
    outlook_client.event_hooks["response"].append(lambda r: responses.append(r) or r.read())
    started = outlook_client.post("/api/accounts/microsoft/connect").json()
    account_id = _wait(outlook_client, started["attempt_id"])["account_id"]
    outlook_client.get(f"/api/accounts/{account_id}/calendars")
    outlook_client.post("/api/sources", json={"account_id": account_id, "calendar_id": "cal-1"})
    outlook_client.get("/api/accounts")
    outlook_client.get("/api/sources")
    for response in responses:
        for secret in SECRETS:
            assert secret not in response.text + str(response.headers)


# ---------------------------------------------------------------- provider

def _provider(fake: FakeMicrosoft, expires_in: float = 3600) -> OutlookProvider:
    return OutlookProvider(fake.client(), "opencal-test", MicrosoftTokens(ACCESS, REFRESH, time.time() + expires_in))


def test_an_expired_token_is_refreshed_and_marked_for_saving(fake: FakeMicrosoft) -> None:
    provider = _provider(fake, expires_in=-10)
    asyncio.run(provider.calendars())
    assert provider.tokens.refresh_token == "NeW-ReFrEsH"
    assert provider.tokens.changed


def test_a_token_graph_refuses_is_refreshed_once(fake: FakeMicrosoft) -> None:
    fake.access = "something else"  # Graph says 401 to the old token
    provider = _provider(fake)
    asyncio.run(provider.calendars())
    assert provider.tokens.access_token == "NeW-AcCeSs"


def test_a_refused_refresh_needs_a_new_sign_in(fake: FakeMicrosoft) -> None:
    fake.refresh_error = "invalid_grant"
    provider = _provider(fake, expires_in=-10)
    with pytest.raises(ReconnectNeeded):
        asyncio.run(provider.fetch(Source(1, "cal-1")))


def test_occurrences_keep_their_series() -> None:
    from datetime import datetime, timezone
    from zoneinfo import ZoneInfo

    from opencal.ics import parse_occurrences

    data = events_to_ics(FakeMicrosoft().items)
    found = {o.title: o for o in parse_occurrences(data, datetime(2026, 11, 1, tzinfo=timezone.utc),
                                                    datetime(2027, 1, 1, tzinfo=timezone.utc), ZoneInfo("UTC"))}
    assert "Cancelled" not in found
    assert (found["Swim"].uid, found["Swim"].recurrence_id, found["Swim"].remote_id) == ("m1", "2026-12-02T17:00:00Z", "o1")
    assert (found["Dentist"].uid, found["Dentist"].recurrence_id, found["Dentist"].remote_id) == ("uid-e1", None, "e1")


FIELDS = EventFields("Swim", "2026-12-02T18:00:00Z", "2026-12-02T19:00:00Z", False)
SWIM = EventRef(uid="m1", remote_id="o1", recurrence_id="2026-12-02T17:00:00Z",
                starts_at="2026-12-02T17:00:00Z", ends_at="2026-12-02T18:00:00Z", all_day=False)


def test_changing_one_occurrence_changes_only_it(fake: FakeMicrosoft) -> None:
    asyncio.run(_provider(fake).update_event(Source(1, "cal-1"), SWIM, FIELDS, "this"))
    method, url, body = fake.calls[-1]
    assert (method, url) == ("PATCH", f"{GRAPH}/me/events/o1")
    assert body["start"] == {"dateTime": "2026-12-02T18:00:00", "timeZone": "UTC"}


def test_changing_the_series_moves_it_by_as_much(fake: FakeMicrosoft) -> None:
    asyncio.run(_provider(fake).update_event(Source(1, "cal-1"), SWIM, FIELDS, "series"))
    method, url, body = fake.calls[-1]
    assert (method, url) == ("PATCH", f"{GRAPH}/me/events/m1")
    assert body["start"] == {"dateTime": "2026-11-25T18:00:00", "timeZone": "UTC"}
    assert body["end"] == {"dateTime": "2026-11-25T19:00:00", "timeZone": "UTC"}


def test_a_series_cant_switch_to_all_day(fake: FakeMicrosoft) -> None:
    all_day = EventFields("Swim", "2026-12-02", "2026-12-03", True)
    with pytest.raises(NotSupported):
        asyncio.run(_provider(fake).update_event(Source(1, "cal-1"), SWIM, all_day, "series"))


def test_deleting_the_series_deletes_its_master(fake: FakeMicrosoft) -> None:
    asyncio.run(_provider(fake).delete_event(Source(1, "cal-1"), SWIM, "series"))
    assert fake.calls[-1][:2] == ("DELETE", f"{GRAPH}/me/events/m1")
    asyncio.run(_provider(fake).delete_event(Source(1, "cal-1"), SWIM, "this"))
    assert fake.calls[-1][:2] == ("DELETE", f"{GRAPH}/me/events/o1")


def test_a_new_all_day_event_uses_the_household_time_zone(fake: FakeMicrosoft) -> None:
    fields = EventFields("Trip", "2026-12-24", "2026-12-26", True, "Lake", "Bring boots")
    asyncio.run(_provider(fake).create_event(Source(1, "cal-1", "America/Chicago"), fields))
    method, url, body = fake.calls[-1]
    assert (method, url) == ("POST", f"{GRAPH}/me/calendars/cal-1/events")
    assert body["isAllDay"] and body["start"] == {"dateTime": "2026-12-24T00:00:00", "timeZone": "America/Chicago"}
    assert body["location"] == {"displayName": "Lake"} and body["body"]["content"] == "Bring boots"
