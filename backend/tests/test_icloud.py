"""iCloud sign-in with an app-specific password, and reading and writing over CalDAV, against a fake iCloud."""

from __future__ import annotations

import asyncio
import base64
import re
from pathlib import Path

import httpx
import icalendar
import pytest
from fastapi.testclient import TestClient

from opencal.config import Config
from opencal.main import create_app
from opencal.network import NetworkService
from opencal.providers.base import EventFields, EventRef, ProviderError, Source
from opencal.providers.icloud import CHANGED, ICloudProvider

APPLE_ID = "alex@icloud.com"
PASSWORD = "abcd-efgh-ijkl-mnop"
HOME = "https://p42-caldav.icloud.com/123/calendars/"
WORK = HOME + "work/"
SWIM = WORK + "swim.ics"

SWIM_ICS = """BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Apple Inc.//iPhone//EN
BEGIN:VTIMEZONE
TZID:America/Chicago
BEGIN:STANDARD
DTSTART:19701101T020000
TZOFFSETFROM:-0500
TZOFFSETTO:-0600
RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU
END:STANDARD
BEGIN:DAYLIGHT
DTSTART:19700308T020000
TZOFFSETFROM:-0600
TZOFFSETTO:-0500
RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU
END:DAYLIGHT
END:VTIMEZONE
BEGIN:VEVENT
UID:swim-1
DTSTAMP:20261101T000000Z
DTSTART;TZID=America/Chicago:20261202T110000
DTEND;TZID=America/Chicago:20261202T120000
RRULE:FREQ=WEEKLY;COUNT=4
SUMMARY:Swim
END:VEVENT
END:VCALENDAR
"""

DENTIST_ICS = """BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//Apple Inc.//iPhone//EN
BEGIN:VEVENT
UID:dentist-1
DTSTAMP:20261101T000000Z
DTSTART:20261201T170000Z
DTEND:20261201T180000Z
SUMMARY:Dentist
END:VEVENT
END:VCALENDAR
"""


def _multistatus(*responses: str) -> httpx.Response:
    body = ('<?xml version="1.0" encoding="UTF-8"?><multistatus xmlns="DAV:" '
            'xmlns:C="urn:ietf:params:xml:ns:caldav" xmlns:A="http://apple.com/ns/ical/">'
            + "".join(responses) + "</multistatus>")
    return httpx.Response(207, content=body.encode(), headers={"Content-Type": "application/xml"})


def _calendar(href: str, name: str, comps: list[str], privileges: list[str]) -> str:
    return (f"<response><href>{href}</href><propstat><prop>"
            "<resourcetype><collection/><C:calendar/></resourcetype>"
            f"<displayname>{name}</displayname><A:calendar-color>#2F6FEBFF</A:calendar-color>"
            "<C:supported-calendar-component-set>"
            + "".join(f'<C:comp name="{c}"/>' for c in comps)
            + "</C:supported-calendar-component-set><current-user-privilege-set>"
            + "".join(f"<privilege><{p}/></privilege>" for p in privileges)
            + "</current-user-privilege-set></prop><status>HTTP/1.1 200 OK</status></propstat></response>")


class FakeICloud:
    def __init__(self) -> None:
        self.password = PASSWORD
        self.objects = {SWIM: [SWIM_ICS, '"1"'], WORK + "dentist.ics": [DENTIST_ICS, '"1"']}
        self.calls: list[tuple[str, str]] = []

    def client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(self.handle))

    def handle(self, request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        self.calls.append((request.method, url))
        expected = "Basic " + base64.b64encode(f"{APPLE_ID}:{self.password}".encode()).decode()
        if request.headers.get("Authorization") != expected:
            return httpx.Response(401)
        body = request.content.decode()
        if request.method == "PROPFIND" and url == "https://caldav.icloud.com/":
            return _multistatus("<response><href>/</href><propstat><prop><current-user-principal>"
                                "<href>/123/principal/</href></current-user-principal></prop></propstat></response>")
        if request.method == "PROPFIND" and url == "https://caldav.icloud.com/123/principal/":
            return _multistatus("<response><href>/123/principal/</href><propstat><prop><C:calendar-home-set>"
                                f"<href>{HOME}</href></C:calendar-home-set></prop></propstat></response>")
        if request.method == "PROPFIND" and url == HOME:
            assert request.headers["Depth"] == "1"
            return _multistatus(
                "<response><href>/123/calendars/</href><propstat><prop><resourcetype><collection/></resourcetype>"
                "</prop></propstat></response>",
                _calendar("/123/calendars/work/", "Work", ["VEVENT"], ["read", "write"]),
                _calendar("/123/calendars/tasks/", "Reminders", ["VTODO"], ["read", "write"]),
                _calendar("/123/calendars/shared/", "Book club", ["VEVENT"], ["read"]),
            )
        if request.method == "REPORT" and url == WORK:
            assert "time-range" in body
            return _multistatus(*(
                f"<response><href>{href.removeprefix('https://p42-caldav.icloud.com')}</href><propstat><prop>"
                f"<getetag>{etag}</getetag><C:calendar-data>{data}</C:calendar-data></prop></propstat></response>"
                for href, (data, etag) in self.objects.items()))
        if request.method == "REPORT":
            return _multistatus()
        if request.method == "GET":
            if url not in self.objects:
                return httpx.Response(404)
            data, etag = self.objects[url]
            return httpx.Response(200, content=data.encode(), headers={"ETag": etag})
        if request.method == "PUT":
            if request.headers.get("If-None-Match") == "*" and url in self.objects:
                return httpx.Response(412)
            if "If-Match" in request.headers and self.objects.get(url, [None, None])[1] != request.headers["If-Match"]:
                return httpx.Response(412)
            old = int(self.objects.get(url, ["", '"0"'])[1].strip('"'))
            self.objects[url] = [body, f'"{old + 1}"']
            return httpx.Response(201)
        if request.method == "DELETE":
            if self.objects.get(url, [None, None])[1] != request.headers.get("If-Match"):
                return httpx.Response(412)
            del self.objects[url]
            return httpx.Response(204)
        return httpx.Response(405)


@pytest.fixture
def fake() -> FakeICloud:
    return FakeICloud()


@pytest.fixture
def icloud_client(config: Config, fake: FakeICloud):
    app = create_app(config, network=NetworkService(None, None), microsoft_client=fake.client())
    with TestClient(app) as c:
        yield c


def _range():
    return {"start": "2026-11-01T00:00:00Z", "end": "2026-12-31T00:00:00Z"}


def test_a_wrong_password_says_so_and_is_never_echoed(icloud_client: TestClient) -> None:
    response = icloud_client.post("/api/accounts/icloud/connect",
                                  json={"apple_id": APPLE_ID, "app_password": "wrong-s3cret"})
    assert response.status_code == 401
    assert response.json()["detail"] == "Apple didn't accept that email and app-specific password."
    assert "wrong-s3cret" not in response.text
    assert icloud_client.get("/api/accounts").json() == []


def test_signs_in_and_reads_a_calendar(icloud_client: TestClient, config: Config) -> None:
    connected = icloud_client.post("/api/accounts/icloud/connect",
                                   json={"apple_id": APPLE_ID, "app_password": " abcd-efgh-ijkl-mnop "}).json()
    assert connected["state"] == "connected"
    account_id = connected["account_id"]

    calendars = icloud_client.get(f"/api/accounts/{account_id}/calendars").json()
    assert calendars == [
        {"id": WORK, "name": "Work", "color": "#2F6FEB", "can_write": True},
        {"id": HOME + "shared/", "name": "Book club", "color": "#2F6FEB", "can_write": False},
    ]
    source = icloud_client.post("/api/sources", json={"account_id": account_id, "calendar_id": WORK,
                                                      "writable": True}).json()
    assert source["source_label"] == "iCloud" and source["writable"]

    events = icloud_client.get("/api/events", params=_range()).json()
    assert sorted(e["title"] for e in events) == ["Dentist", "Swim", "Swim", "Swim", "Swim"]
    first_swim = next(e for e in events if e["title"] == "Swim")
    assert first_swim["start"] == "2026-12-02T17:00:00Z" and first_swim["repeating"]

    # Signing in again with the same Apple ID keeps one account.
    again = icloud_client.post("/api/accounts/icloud/connect", json={"apple_id": APPLE_ID, "app_password": PASSWORD})
    assert again.json()["account_id"] == account_id
    assert PASSWORD.encode() not in Path(config.db_path).read_bytes()


def test_a_revoked_password_needs_a_new_sign_in(icloud_client: TestClient, fake: FakeICloud) -> None:
    account_id = icloud_client.post("/api/accounts/icloud/connect",
                                    json={"apple_id": APPLE_ID, "app_password": PASSWORD}).json()["account_id"]
    source = icloud_client.post("/api/sources", json={"account_id": account_id, "calendar_id": WORK}).json()
    fake.password = "revoked"
    icloud_client.portal.call(icloud_client.app.state.syncer.sync_source, source["id"])
    row = next(s for s in icloud_client.get("/api/sources").json() if s["id"] == source["id"])
    assert row["account_status"] == "reconnect_needed"
    assert "Dentist" in [e["title"] for e in icloud_client.get("/api/events", params=_range()).json()]


# ---------------------------------------------------------------- writing

def _provider(fake: FakeICloud) -> ICloudProvider:
    return ICloudProvider(fake.client(), APPLE_ID, PASSWORD, HOME)


SWIM_REF = EventRef(uid="swim-1", remote_id=SWIM, recurrence_id="2026-12-09T17:00:00Z",
                    starts_at="2026-12-09T17:00:00Z", ends_at="2026-12-09T18:00:00Z", all_day=False)
LATE = EventFields("Swim late", "2026-12-09T18:00:00Z", "2026-12-09T19:00:00Z", False)


def _events(fake: FakeICloud, href: str) -> list[icalendar.Event]:
    return [c for c in icalendar.Calendar.from_ical(fake.objects[href][0]).walk("VEVENT")]


def test_creates_a_new_event(fake: FakeICloud) -> None:
    fields = EventFields("Recital", "2026-12-05T23:00:00Z", "2026-12-06T00:00:00Z", False, "School", None)
    asyncio.run(_provider(fake).create_event(Source(1, WORK, "America/Chicago"), fields))
    href = next(h for h in fake.objects if h not in (SWIM, WORK + "dentist.ics"))
    assert re.fullmatch(re.escape(WORK) + r"[0-9A-F-]{36}\.ics", href)
    event = _events(fake, href)[0]
    assert str(event["SUMMARY"]) == "Recital" and str(event["LOCATION"]) == "School"
    assert event.decoded("DTSTART").isoformat() == "2026-12-05T17:00:00-06:00"


def test_changing_one_occurrence_adds_an_override(fake: FakeICloud) -> None:
    asyncio.run(_provider(fake).update_event(Source(1, WORK), SWIM_REF, LATE, "this"))
    master, override = _events(fake, SWIM)
    assert "RRULE" in master and str(master["SUMMARY"]) == "Swim"
    assert str(override["SUMMARY"]) == "Swim late"
    assert override.decoded("RECURRENCE-ID").isoformat() == "2026-12-09T17:00:00+00:00"


def test_changing_the_series_moves_it(fake: FakeICloud) -> None:
    asyncio.run(_provider(fake).update_event(Source(1, WORK, "America/Chicago"), SWIM_REF, LATE, "series"))
    (master,) = _events(fake, SWIM)
    assert str(master["SUMMARY"]) == "Swim late" and "RRULE" in master
    assert master.decoded("DTSTART").isoformat() == "2026-12-02T12:00:00-06:00"


def test_deleting_one_occurrence_adds_an_exdate(fake: FakeICloud) -> None:
    asyncio.run(_provider(fake).delete_event(Source(1, WORK), SWIM_REF, "this"))
    (master,) = _events(fake, SWIM)
    assert "EXDATE" in master


def test_deleting_the_series_deletes_the_file(fake: FakeICloud) -> None:
    asyncio.run(_provider(fake).delete_event(Source(1, WORK), SWIM_REF, "series"))
    assert SWIM not in fake.objects


def test_a_change_made_elsewhere_first_is_never_overwritten(fake: FakeICloud) -> None:
    provider = _provider(fake)
    original = provider._get

    async def stale_get(href):
        calendar, _ = await original(href)
        return calendar, '"stale"'

    provider._get = stale_get
    with pytest.raises(ProviderError, match=CHANGED):
        asyncio.run(provider.update_event(Source(1, WORK), SWIM_REF, LATE, "this"))
    assert fake.objects[SWIM][0] == SWIM_ICS
