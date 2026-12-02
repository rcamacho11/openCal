"""The location (docs/backend.md, Location): town search, Set automatically, and saving."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Iterator
from pathlib import Path

import httpx
import pytest
import respx
from fastapi.testclient import TestClient

from opencal import db
from opencal.config import Config
from opencal.main import create_app
from opencal.network import CommandResult, NetworkService
from opencal.places import (
    LOOKUP_URL,
    LocationService,
    PlaceError,
    PlaceService,
    distance_km,
    fold,
)
from opencal.settings import load_settings

PORTLAND_OR = 5746545
PORTLAND_ME = 4975802
# Somewhere in Portland, Oregon, as an address lookup might put it.
NEAR_PORTLAND = {"ip": "203.0.113.9", "latitude": 45.51, "longitude": -122.66, "city": "Portland"}

SMALL = "\n".join([
    "1\tSão Paulo\tSao Paulo\tSão Paulo\tBrazil\t-23.5475\t-46.6361\tAmerica/Sao_Paulo\t12000000",
    "2\tNew York City\t\tNew York\tUnited States\t40.7143\t-74.0060\tAmerica/New_York\t8800000",
    "3\tPortland\t\tOregon\tUnited States\t45.5234\t-122.6762\tAmerica/Los_Angeles\t652503",
    "4\tPorto\t\tPorto\tPortugal\t41.1496\t-8.6110\tEurope/Lisbon\t250000",
    "5\tPortland\t\tMaine\tUnited States\t43.6574\t-70.2589\tAmerica/New_York\t66881",
    "6\tYorktown\t\tVirginia\tUnited States\t37.2388\t-76.5097\tAmerica/New_York\t20000",
]) + "\n"


def _run(coro):
    return asyncio.run(coro)


@pytest.fixture
def small(tmp_path: Path) -> PlaceService:
    path = tmp_path / "cities.tsv"
    path.write_text(SMALL, encoding="utf-8")
    return PlaceService(httpx.AsyncClient(), path)


class FakeTimedatectl:
    def __init__(self, code: int = 0) -> None:
        self.code = code
        self.calls: list[list[str]] = []

    async def __call__(self, args: list[str], stdin: str | None) -> CommandResult:
        self.calls.append(args)
        return CommandResult(self.code, "", "")


@pytest.fixture
def timedatectl() -> FakeTimedatectl:
    return FakeTimedatectl()


@pytest.fixture
def app_client(config: Config, timedatectl: FakeTimedatectl) -> Iterator[TestClient]:
    network = NetworkService(None, "timedatectl", run=timedatectl)
    with TestClient(create_app(config, network=network)) as c:
        yield c


def _settings(config: Config):
    with db.connect(config.db_path) as conn:
        return load_settings(conn)


# ---------------------------------------------------------------- search

def test_fold_drops_case_and_accents() -> None:
    assert fold("São Paulo") == "sao paulo"
    assert fold("ZÜRICH") == "zurich"


def test_names_that_start_with_the_query_come_before_words_inside(small: PlaceService) -> None:
    # Yorktown starts with "york"; New York City only has it as a later word.
    assert [p.id for p in small.search("york")] == [6, 2]


def test_search_starts_with_the_name_biggest_first(small: PlaceService) -> None:
    assert [p.id for p in small.search("port")] == [3, 4, 5]


def test_search_ignores_case_accents_and_extra_spaces(small: PlaceService) -> None:
    assert [p.id for p in small.search("  SAO   paulo ")] == [1]
    assert [p.id for p in small.search("são")] == [1]


def test_a_comma_narrows_by_region_or_country(small: PlaceService) -> None:
    assert [p.id for p in small.search("portland, maine")] == [5]
    assert [p.id for p in small.search("port, portugal")] == [4]
    assert [p.id for p in small.search("portland, united")] == [3, 5]


def test_empty_search_finds_nothing(small: PlaceService) -> None:
    assert small.search("") == []
    assert small.search(" , oregon") == []


def test_search_stops_at_the_limit(small: PlaceService) -> None:
    assert len(small.search("p", limit=2)) == 2


def test_the_shipped_list_finds_portland_oregon_first() -> None:
    places = PlaceService(httpx.AsyncClient())
    found = places.search("portland")
    assert found[0].id == PORTLAND_OR
    assert found[0].timezone == "America/Los_Angeles"
    assert PORTLAND_ME in [p.id for p in found]
    assert len(places._rows or []) > 30000


# ---------------------------------------------------------------- nearest

def test_distance_is_in_kilometers() -> None:
    # Portland, Oregon to Portland, Maine is about 4,080 km in a straight line.
    assert 4000 < distance_km(45.5234, -122.6762, 43.6574, -70.2589) < 4150
    assert distance_km(10, 10, 10, 10) == 0


def test_nearest_picks_the_closest_town(small: PlaceService) -> None:
    assert small.nearest(45.4, -122.5).id == 3


def test_nearest_picks_nothing_over_100_km_away(small: PlaceService) -> None:
    assert small.nearest(0.0, 0.0) is None


# ---------------------------------------------------------------- Set automatically lookup

@respx.mock
def test_locate_keeps_only_the_nearest_town(small: PlaceService) -> None:
    route = respx.get(LOOKUP_URL).respond(200, json=NEAR_PORTLAND, headers={"Set-Cookie": "id=abc"})
    place = _run(small.locate())
    assert place.id == 3
    assert route.call_count == 1
    assert "cookie" not in route.calls.last.request.headers
    # Nothing from one lookup goes with the next.
    assert not small.client.cookies
    _run(small.locate())
    assert "cookie" not in route.calls.last.request.headers


@pytest.mark.parametrize("answer", [
    httpx.Response(429, json={"error": True, "reason": "RateLimited"}),
    httpx.Response(200, text="not json"),
    httpx.Response(200, json={"error": True}),
    httpx.Response(200, json={"latitude": None, "longitude": None}),
    httpx.Response(200, json={"latitude": 0.0, "longitude": 0.0}),  # nowhere near a town
])
@respx.mock
def test_locate_fails_safely(small: PlaceService, answer: httpx.Response) -> None:
    respx.get(LOOKUP_URL).mock(return_value=answer)
    with pytest.raises(PlaceError) as caught:
        _run(small.locate())
    assert caught.value.status == 502


@respx.mock
def test_locate_offline_fails_safely(small: PlaceService) -> None:
    respx.get(LOOKUP_URL).mock(side_effect=httpx.ConnectError("offline"))
    with pytest.raises(PlaceError):
        _run(small.locate())


# ---------------------------------------------------------------- time zone

def test_set_timezone_runs_timedatectl(timedatectl: FakeTimedatectl) -> None:
    network = NetworkService(None, "timedatectl", run=timedatectl)
    assert _run(network.set_timezone("America/Los_Angeles")) is True
    assert timedatectl.calls == [["timedatectl", "set-timezone", "America/Los_Angeles"]]


@pytest.mark.parametrize("name", ["", "-h", "Not/AZone", "../etc/passwd"])
def test_set_timezone_refuses_odd_names(timedatectl: FakeTimedatectl, name: str) -> None:
    network = NetworkService(None, "timedatectl", run=timedatectl)
    assert _run(network.set_timezone(name)) is False
    assert timedatectl.calls == []


def test_set_timezone_without_timedatectl_says_no() -> None:
    assert _run(NetworkService(None, None).set_timezone("Europe/Lisbon")) is False


def test_set_timezone_reports_a_refusal() -> None:
    network = NetworkService(None, "timedatectl", run=FakeTimedatectl(code=1))
    assert _run(network.set_timezone("Europe/Lisbon")) is False


# ---------------------------------------------------------------- API

def test_search_route(app_client: TestClient) -> None:
    rows = app_client.get("/api/places", params={"q": "portland"}).json()
    assert rows[0] == {
        "id": PORTLAND_OR, "name": "Portland", "region": "Oregon", "country": "United States",
        "latitude": 45.5234, "longitude": -122.6762, "timezone": "America/Los_Angeles", "population": 652503,
    }
    assert len(rows) <= 8


def test_search_route_refuses_a_long_query(app_client: TestClient) -> None:
    assert app_client.get("/api/places", params={"q": "x" * 81}).status_code == 422


def test_place_details_have_sunrise_sunset_and_offset(app_client: TestClient) -> None:
    body = app_client.get(f"/api/places/{PORTLAND_OR}").json()
    assert body["name"] == "Portland"
    assert body["utc_offset_minutes"] in (-480, -420)
    assert body["sunrise"] < body["sunset"]


def test_unknown_place_is_404(app_client: TestClient) -> None:
    assert app_client.get("/api/places/1").status_code == 404


def test_picking_a_town_saves_everything_together(
        app_client: TestClient, config: Config, timedatectl: FakeTimedatectl) -> None:
    body = app_client.put("/api/location", json={"place_id": PORTLAND_OR}).json()
    assert body["place"]["id"] == PORTLAND_OR
    assert body["system_timezone"] is True
    s = _settings(config)
    assert (s.latitude, s.longitude, s.timezone, s.place_id) == (45.5234, -122.6762, "America/Los_Angeles",
                                                                 PORTLAND_OR)
    assert s.location_auto is False
    assert timedatectl.calls == [["timedatectl", "set-timezone", "America/Los_Angeles"]]
    assert app_client.get("/api/location").json()["place"]["region"] == "Oregon"


def test_the_location_is_saved_even_when_the_system_time_zone_fails(
        app_client: TestClient, config: Config, timedatectl: FakeTimedatectl) -> None:
    timedatectl.code = 1
    body = app_client.put("/api/location", json={"place_id": PORTLAND_ME}).json()
    assert body["system_timezone"] is False
    assert _settings(config).timezone == "America/New_York"


def test_typed_coordinates_turn_auto_off_and_keep_the_time_zone(app_client: TestClient, config: Config) -> None:
    app_client.put("/api/location", json={"place_id": PORTLAND_OR})
    body = app_client.put("/api/location", json={"latitude": 45.4, "longitude": -122.5}).json()
    assert body["place"] is None
    s = _settings(config)
    assert (s.latitude, s.longitude, s.place_id, s.timezone) == (45.4, -122.5, None, "America/Los_Angeles")


def test_both_coordinates_empty_clears_the_location(app_client: TestClient, config: Config) -> None:
    app_client.put("/api/location", json={"place_id": PORTLAND_OR})
    app_client.put("/api/location", json={"latitude": None, "longitude": None})
    s = _settings(config)
    assert (s.latitude, s.longitude, s.place_id) == (None, None, None)


@pytest.mark.parametrize("body", [
    {},
    {"place_id": PORTLAND_OR, "auto": True},
    {"place_id": PORTLAND_OR, "latitude": 1, "longitude": 1},
    {"latitude": 45.0},
    {"latitude": 91, "longitude": 0},
    {"auto": False},
    {"place_id": None},
])
def test_location_needs_exactly_one_way(app_client: TestClient, body: dict) -> None:
    assert app_client.put("/api/location", json=body).status_code == 422


@respx.mock
def test_set_automatically_saves_the_nearest_town(app_client: TestClient, config: Config) -> None:
    respx.get(LOOKUP_URL).respond(200, json=NEAR_PORTLAND)
    body = app_client.post("/api/location/auto").json()
    assert body["place"]["id"] == PORTLAND_OR
    s = _settings(config)
    assert s.location_auto is True
    assert s.location_checked_at is not None
    assert s.timezone == "America/Los_Angeles"


@respx.mock
def test_the_switch_turned_on_looks_up_at_once(app_client: TestClient, config: Config) -> None:
    respx.get(LOOKUP_URL).respond(200, json=NEAR_PORTLAND)
    app_client.put("/api/location", json={"auto": True})
    assert _settings(config).location_auto is True


@respx.mock
def test_a_failed_lookup_saves_nothing(app_client: TestClient, config: Config) -> None:
    respx.get(LOOKUP_URL).mock(side_effect=httpx.ConnectError("offline"))
    response = app_client.post("/api/location/auto")
    assert response.status_code == 502
    assert response.json()["detail"] == "Couldn't find your location from the internet. Type your town instead."
    s = _settings(config)
    assert (s.latitude, s.location_auto) == (None, False)


@respx.mock
def test_the_address_and_the_answer_are_never_logged(
        app_client: TestClient, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    respx.get(LOOKUP_URL).respond(200, json=NEAR_PORTLAND)
    app_client.post("/api/location/auto")
    assert "203.0.113.9" not in caplog.text
    assert "45.51" not in caplog.text


# ---------------------------------------------------------------- refresh

def _service(config: Config, small: PlaceService, timedatectl: FakeTimedatectl) -> LocationService:
    db.init_db(config.db_path)
    return LocationService(config.db_path, small, NetworkService(None, "timedatectl", run=timedatectl))


@respx.mock
def test_refresh_does_nothing_when_auto_is_off(config: Config, small: PlaceService,
                                               timedatectl: FakeTimedatectl) -> None:
    route = respx.get(LOOKUP_URL).respond(200, json=NEAR_PORTLAND)
    _run(_service(config, small, timedatectl).refresh())
    assert route.call_count == 0


@respx.mock
def test_refresh_ignores_a_small_move(config: Config, small: PlaceService, timedatectl: FakeTimedatectl) -> None:
    service = _service(config, small, timedatectl)
    respx.get(LOOKUP_URL).respond(200, json=NEAR_PORTLAND)
    _run(service.automatic())
    first = _settings(config)
    # 30 km away still counts as the same place.
    respx.get(LOOKUP_URL).respond(200, json={"latitude": 45.75, "longitude": -122.6})
    timedatectl.calls.clear()
    _run(service.refresh())
    after = _settings(config)
    assert (after.latitude, after.place_id) == (first.latitude, first.place_id)
    assert after.location_checked_at is not None
    assert timedatectl.calls == []


@respx.mock
def test_refresh_follows_a_real_move(config: Config, small: PlaceService, timedatectl: FakeTimedatectl) -> None:
    service = _service(config, small, timedatectl)
    respx.get(LOOKUP_URL).respond(200, json=NEAR_PORTLAND)
    _run(service.automatic())
    respx.get(LOOKUP_URL).respond(200, json={"latitude": 43.66, "longitude": -70.26})
    _run(service.refresh())
    after = _settings(config)
    assert (after.place_id, after.timezone, after.location_auto) == (5, "America/New_York", True)
    assert timedatectl.calls[-1] == ["timedatectl", "set-timezone", "America/New_York"]


@respx.mock
def test_refresh_offline_keeps_the_old_place(config: Config, small: PlaceService,
                                             timedatectl: FakeTimedatectl) -> None:
    service = _service(config, small, timedatectl)
    respx.get(LOOKUP_URL).respond(200, json=NEAR_PORTLAND)
    _run(service.automatic())
    respx.get(LOOKUP_URL).mock(side_effect=httpx.ConnectError("offline"))
    with pytest.raises(PlaceError):
        _run(service.refresh())
    assert _settings(config).place_id == 3
