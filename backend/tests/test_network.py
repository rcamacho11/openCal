"""Wi-Fi through nmcli (docs/backend.md, Wi-Fi), with a fake nmcli that records what it is sent."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from opencal.config import Config
from opencal.main import create_app
from opencal.network import CommandResult, NetworkError, NetworkService, bars, split_terse

PASSWORD = "hunter2-Wifi-S3cret"
ROOT = Path(__file__).resolve().parents[2]

SCAN = "\n".join([
    " :Park home:62:WPA2",
    "*:Park home:81:WPA2",
    " :Park home 5G:70:WPA2 WPA3",
    " :Library guest:30:",
    " ::90:WPA2",  # a hidden network has no name
    " :Cafe\\: upstairs:12:--",
])


class FakeNmcli:
    """Answers like nmcli on a Pi, and remembers every call with its stdin."""

    def __init__(self, devices: str = "wifi:disconnected:\nloopback:connected (externally):lo",
                 connect: CommandResult | None = None, radio: str = "enabled",
                 radio_on: CommandResult | None = None, rescan: CommandResult | None = None) -> None:
        self.devices = devices
        # Raspberry Pi OS ships with NetworkManager's Wi-Fi switched off until a country is set.
        self.radio = radio
        self.radio_on = radio_on or CommandResult(0, "", "")
        # What `--rescan yes` answers, when it isn't the list (a scan NetworkManager refuses).
        self.rescan = rescan
        self.connectivity = "none"
        self.clock = "no"
        self.connect_result = connect or CommandResult(0, "Device 'wlan0' successfully activated.", "")
        self.calls: list[tuple[list[str], str | None]] = []
        self.gate: asyncio.Event | None = None

    async def __call__(self, args: list[str], stdin: str | None) -> CommandResult:
        self.calls.append((args, stdin))
        tool, rest = args[0], args[1:]
        if tool == "timedatectl":
            return CommandResult(0, self.clock + "\n", "")
        if rest[-2:] == ["device", "status"]:
            return CommandResult(0, self.devices, "")
        if "connectivity" in rest:
            return CommandResult(0, self.connectivity + "\n", "")
        if rest[-3:] == ["radio", "wifi", "on"]:
            if self.radio_on.code == 0:
                self.radio = "enabled"
            return self.radio_on
        if rest[-2:] == ["radio", "wifi"]:
            return CommandResult(0, self.radio + "\n", "")
        if "list" in rest and "ACTIVE,SSID" in rest:
            return CommandResult(0, "no:Library guest\nyes:Park home\n", "")
        if "list" in rest:
            if self.radio != "enabled":
                return CommandResult(0, "", "")  # the radio is off, so nothing is in range
            if self.rescan and rest[-2:] == ["--rescan", "yes"]:
                return self.rescan
            return CommandResult(0, SCAN, "")
        if "connect" in rest:
            if self.gate:
                await self.gate.wait()
            if self.connect_result.code == 0:
                self.devices = "wifi:connected:Park home"
                self.connectivity = "full"
                self.clock = "yes"
            return self.connect_result
        if rest[:2] == ["connection", "delete"]:
            self.devices = "wifi:disconnected:"
            return CommandResult(0, "", "")
        return CommandResult(1, "", "unknown")


async def _no_wait(_seconds: float) -> None:
    return None


def _service(fake: FakeNmcli) -> NetworkService:
    service = NetworkService("nmcli", "timedatectl", run=fake)
    service.sleep = _no_wait  # waits for the radio to come up take no time in tests
    return service


def _run(coro):
    return asyncio.run(coro)


# ---------------------------------------------------------------- parsing

def test_terse_lines_keep_escaped_colons() -> None:
    assert split_terse("*:Cafe\\: upstairs:12:--") == ["*", "Cafe: upstairs", "12", "--"]
    assert split_terse("a\\\\b:c") == ["a\\b", "c"]


@pytest.mark.parametrize(("signal", "expected"), [(0, 1), (24, 1), (25, 2), (50, 3), (74, 3), (75, 4), (100, 4)])
def test_signal_becomes_bars(signal: int, expected: int) -> None:
    assert bars(signal) == expected


# ---------------------------------------------------------------- status

def test_status_with_no_network() -> None:
    status = _run(_service(FakeNmcli()).status())
    assert status == {"wifi": True, "connected": None, "network": None, "internet": False, "clock_synced": False}


def test_status_on_wifi_uses_the_network_name() -> None:
    fake = FakeNmcli(devices="wifi:connected:Park home 1")
    fake.connectivity, fake.clock = "full", "yes"
    status = _run(_service(fake).status())
    assert status == {"wifi": True, "connected": "wifi", "network": "Park home", "internet": True,
                      "clock_synced": True}


def test_a_cable_counts_before_wifi() -> None:
    fake = FakeNmcli(devices="ethernet:connected:Wired connection 1\nwifi:disconnected:")
    status = _run(_service(fake).status())
    assert status["connected"] == "ethernet"
    assert status["network"] is None


def test_without_nmcli_wifi_is_off() -> None:
    status = _run(NetworkService(None, None).status())
    assert status["wifi"] is False
    assert status["clock_synced"] is True


def test_a_pi_with_no_wifi_chip_cannot_set_up_wifi() -> None:
    status = _run(_service(FakeNmcli(devices="ethernet:unavailable:")).status())
    assert status["wifi"] is False


# ---------------------------------------------------------------- scan

def test_scan_merges_names_and_puts_the_one_in_use_first() -> None:
    rows = _run(_service(FakeNmcli()).scan())
    assert rows == [
        {"ssid": "Park home", "bars": 4, "secure": True, "connected": True},
        {"ssid": "Park home 5G", "bars": 3, "secure": True, "connected": False},
        {"ssid": "Library guest", "bars": 2, "secure": False, "connected": False},
        {"ssid": "Cafe: upstairs", "bars": 1, "secure": False, "connected": False},
    ]


def test_fr_wifi_scan_turns_the_radio_on_when_it_is_off() -> None:
    """Issue #84: a fresh card has NetworkManager's Wi-Fi off, so the list came back empty."""
    fake = FakeNmcli(radio="disabled")
    rows = _run(_service(fake).scan())
    assert [r["ssid"] for r in rows] == ["Park home", "Park home 5G", "Library guest", "Cafe: upstairs"]
    assert ["nmcli", "radio", "wifi", "on"] in [args for args, _ in fake.calls]


def test_fr_wifi_scan_leaves_a_radio_that_is_on_alone() -> None:
    fake = FakeNmcli()
    _run(_service(fake).scan())
    assert ["nmcli", "radio", "wifi", "on"] not in [args for args, _ in fake.calls]


def test_fr_wifi_scan_says_so_when_the_radio_stays_off() -> None:
    fake = FakeNmcli(radio="disabled", radio_on=CommandResult(1, "", "Error: not authorized"))
    with pytest.raises(NetworkError) as caught:
        _run(_service(fake).scan())
    assert caught.value.status == 503
    assert "Wi-Fi is switched off" in str(caught.value)
    assert "not authorized" not in str(caught.value)


def test_fr_wifi_scan_uses_the_last_scan_when_a_new_one_is_refused() -> None:
    refused = CommandResult(1, "", "Error: Scanning not allowed immediately following previous scan.")
    rows = _run(_service(FakeNmcli(rescan=refused)).scan())
    assert rows[0]["ssid"] == "Park home"


def test_fr_wifi_scan_fails_plainly_when_nmcli_fails() -> None:
    class Broken(FakeNmcli):
        async def __call__(self, args, stdin):
            if "list" in args:
                return CommandResult(8, "", "Error: NetworkManager is not running.")
            return await super().__call__(args, stdin)

    with pytest.raises(NetworkError) as caught:
        _run(_service(Broken()).scan())
    assert caught.value.status == 502
    assert "NetworkManager" not in str(caught.value)


def test_polkit_rule_lets_opencal_turn_the_wifi_radio_on() -> None:
    rule = (ROOT / "deploy/pi/50-opencal-network.rules").read_text()
    assert '"org.freedesktop.NetworkManager.enable-disable-wifi"' in rule


def test_the_image_starts_with_networkmanager_wifi_on() -> None:
    """pi-gen writes WirelessEnabled=false when no country is set. The image must undo it."""
    stage = (ROOT / "deploy/pi/image/stage-opencal/00-opencal/00-run.sh").read_text()
    assert "WirelessEnabled=true" in stage
    assert "NetworkManager.state" in stage


# ---------------------------------------------------------------- connect

def test_connect_sends_the_password_only_on_stdin() -> None:
    fake = FakeNmcli()
    status = _run(_service(fake).connect("Park home", PASSWORD))
    assert status["connected"] == "wifi"
    connect = next(c for c in fake.calls if "connect" in c[0])
    assert connect[0][-3:] == ["wifi", "connect", "Park home"]
    assert "--ask" in connect[0]
    assert connect[1] == PASSWORD + "\n"
    assert all(PASSWORD not in " ".join(args) for args, _ in fake.calls)


def test_hidden_network_is_asked_for_by_name() -> None:
    fake = FakeNmcli()
    _run(_service(fake).connect("Attic", PASSWORD, hidden=True))
    connect = next(c for c in fake.calls if "connect" in c[0])
    assert connect[0][-2:] == ["hidden", "yes"]


def test_wrong_password_is_401_and_the_profile_is_deleted() -> None:
    refused = CommandResult(4, "", f"Error: Connection activation failed: Secrets were required. {PASSWORD}")
    fake = FakeNmcli(connect=refused)
    with pytest.raises(Exception) as caught:
        _run(_service(fake).connect("Park home", PASSWORD))
    assert caught.value.status == 401
    assert PASSWORD not in str(caught.value)
    assert ["nmcli", "connection", "delete", "id", "Park home"] in [args for args, _ in fake.calls]


def test_missing_network_is_404() -> None:
    fake = FakeNmcli(connect=CommandResult(10, "", "Error: No network with SSID 'Gone' found."))
    with pytest.raises(Exception) as caught:
        _run(_service(fake).connect("Gone", PASSWORD))
    assert caught.value.status == 404


def test_other_failures_are_502_without_nmcli_text() -> None:
    fake = FakeNmcli(connect=CommandResult(3, "", "Error: Timeout expired (40 seconds)"))
    with pytest.raises(Exception) as caught:
        _run(_service(fake).connect("Park home", PASSWORD))
    assert caught.value.status == 502
    assert "Timeout" not in str(caught.value)


def test_a_name_starting_with_a_dash_is_refused() -> None:
    fake = FakeNmcli()
    with pytest.raises(Exception) as caught:
        _run(_service(fake).connect("--help", None))
    assert caught.value.status == 422
    assert fake.calls == []


def test_two_connects_at_once_give_409() -> None:
    fake = FakeNmcli()
    fake.gate = asyncio.Event()
    service = _service(fake)

    async def both():
        first = asyncio.create_task(service.connect("Park home", PASSWORD))
        await asyncio.sleep(0)
        with pytest.raises(Exception) as caught:
            await service.connect("Park home 5G", PASSWORD)
        fake.gate.set()
        await first
        return caught.value.status

    assert _run(both()) == 409


def test_forget_deletes_the_connection_in_use() -> None:
    fake = FakeNmcli(devices="wifi:connected:Park home 1")
    _run(_service(fake).forget())
    assert ["nmcli", "connection", "delete", "id", "Park home 1"] in [args for args, _ in fake.calls]


def test_forget_when_not_on_wifi_is_404() -> None:
    with pytest.raises(Exception) as caught:
        _run(_service(FakeNmcli()).forget())
    assert caught.value.status == 404


# ---------------------------------------------------------------- API

@pytest.fixture
def fake() -> FakeNmcli:
    return FakeNmcli()


@pytest.fixture
def wifi_client(config: Config, fake: FakeNmcli) -> Iterator[TestClient]:
    with TestClient(create_app(config, network=_service(fake))) as c:
        yield c


def test_api_network_scan_and_connect(wifi_client: TestClient, fake: FakeNmcli,
                                      caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    assert wifi_client.get("/api/network").json()["connected"] is None
    assert wifi_client.get("/api/wifi/networks").json()[0]["ssid"] == "Park home"
    joined = wifi_client.post("/api/wifi/connect", json={"ssid": "Park home", "password": PASSWORD})
    assert joined.status_code == 200
    assert joined.json() == {"wifi": True, "connected": "wifi", "network": "Park home", "internet": True,
                             "clock_synced": True}
    assert PASSWORD not in joined.text
    assert PASSWORD not in caplog.text
    assert wifi_client.delete("/api/wifi").status_code == 204


def test_api_wrong_password_never_echoes_it(config: Config, caplog: pytest.LogCaptureFixture) -> None:
    caplog.set_level(logging.DEBUG)
    refused = CommandResult(4, "", f"Secrets were required {PASSWORD}")
    with TestClient(create_app(config, network=_service(FakeNmcli(connect=refused)))) as c:
        answer = c.post("/api/wifi/connect", json={"ssid": "Park home", "password": PASSWORD})
        bad = c.post("/api/wifi/connect", json={"ssid": "x" * 40, "password": PASSWORD})
    assert answer.status_code == 401
    assert answer.json()["detail"] == "That password didn't work. Check it and try again."
    assert bad.status_code == 422
    for text in (answer.text, bad.text, caplog.text):
        assert PASSWORD not in text


def test_api_scan_with_the_radio_stuck_off_says_so(config: Config) -> None:
    fake = FakeNmcli(radio="disabled", radio_on=CommandResult(1, "", "Error: not authorized"))
    with TestClient(create_app(config, network=_service(fake))) as c:
        answer = c.get("/api/wifi/networks")
    assert answer.status_code == 503
    assert answer.json()["detail"].startswith("Wi-Fi is switched off")


def test_api_without_nmcli_is_503(config: Config) -> None:
    with TestClient(create_app(config, network=NetworkService(None, None))) as c:
        assert c.get("/api/network").json()["wifi"] is False
        assert c.get("/api/wifi/networks").status_code == 503
        assert c.post("/api/wifi/connect", json={"ssid": "Park home"}).status_code == 503
        assert c.delete("/api/wifi").status_code == 503
