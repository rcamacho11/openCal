"""The installer's setup file: export in setup mode, first boot as root, import at start (issue #79)."""

from __future__ import annotations

import json
import stat
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from opencal import db, firstboot, repo, setup_file
from opencal.config import Config
from opencal.main import create_app
from opencal.network import NetworkService
from opencal.secrets import SecretBox

WIFI_PASSWORD = "sunflower-42-secret"
SESSION = '{"uid": "session-secret-uid", "passphrase": "key-passphrase-secret"}'
LINK = "https://calendar.google.com/calendar/ical/secret-link-token/basic.ics"


def sample() -> dict:
    return {
        "format": 1,
        "wifi": {"ssid": "Park home", "password": WIFI_PASSWORD, "hidden": False},
        "people": [{"key": "p1", "name": "Alex", "color": "blue"}, {"key": "p2", "name": "Jordan", "color": "purple"}],
        "accounts": [
            {"provider": "proton", "auth_type": "password", "label": "alex@proton.me", "secret": SESSION,
             "sources": [{"name": "Personal", "remote_ref": "cal-1", "person": "p1", "enabled": True, "writable": False},
                         {"name": "Work", "remote_ref": "cal-2", "person": "p1", "enabled": False, "writable": False}]},
            {"provider": "ics", "auth_type": "share_link", "label": "Share links", "secret": None,
             "sources": [{"name": "Jordan", "remote_ref": LINK, "person": "p2", "enabled": True, "writable": False}]},
        ],
    }


def no_secrets(text: str) -> None:
    for secret in (WIFI_PASSWORD, "session-secret-uid", "key-passphrase-secret", "secret-link-token"):
        assert secret not in text


# ---------------------------------------------------------------- checking

def test_check_accepts_a_full_file():
    data = setup_file.check(sample())
    assert data["wifi"]["ssid"] == "Park home"
    assert [p["name"] for p in data["people"]] == ["Alex", "Jordan"]
    assert len(data["accounts"][0]["sources"]) == 2


def test_check_accepts_no_wifi_and_no_calendars():
    data = setup_file.check({"format": 1, "wifi": None, "people": [], "accounts": []})
    assert data == {"format": 1, "wifi": None, "people": [], "accounts": []}


def test_open_network_has_no_password():
    data = setup_file.check(dict(sample(), wifi={"ssid": "Library guest", "password": None}))
    assert data["wifi"]["password"] is None


@pytest.mark.parametrize("change", [
    lambda d: d.update(format=2),
    lambda d: d["wifi"].update(password="short"),
    lambda d: d["wifi"].update(ssid="x" * 33),
    lambda d: d["people"][0].update(color="red"),
    lambda d: d["people"].append({"key": "p1", "name": "Again", "color": "blue"}),
    lambda d: d["accounts"][0]["sources"][0].update(person="p9"),
    lambda d: d["accounts"][0].update(provider="notion"),
    lambda d: d["accounts"][0].update(secret=None),
    lambda d: d["accounts"][1].update(secret="not for share links"),
    lambda d: d["accounts"][0].update(sources=[]),
    lambda d: d["accounts"][0]["sources"][0].update(writable="yes"),
])
def test_check_refuses_a_bad_file_without_quoting_it(change):
    data = sample()
    change(data)
    with pytest.raises(setup_file.SetupError) as error:
        setup_file.check(data)
    no_secrets(str(error.value))


def test_load_refuses_broken_json_without_quoting_it(tmp_path: Path):
    path = tmp_path / "setup.json"
    path.write_text('{"wifi": {"password": "' + WIFI_PASSWORD + '"')
    with pytest.raises(setup_file.SetupError) as error:
        setup_file.load(path)
    assert error.value.__cause__ is None and error.value.__suppress_context__
    no_secrets(str(error.value))


def test_load_refuses_a_huge_file(tmp_path: Path):
    path = tmp_path / "setup.json"
    path.write_bytes(b" " * (setup_file.MAX_BYTES + 1))
    with pytest.raises(setup_file.SetupError):
        setup_file.load(path)


def test_wipe_overwrites_then_deletes(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    path = tmp_path / "setup.json"
    path.write_text(WIFI_PASSWORD)
    seen = []
    real_unlink = Path.unlink

    def unlink(self, missing_ok=False):
        seen.append(self.read_bytes())
        real_unlink(self, missing_ok=missing_ok)

    monkeypatch.setattr(Path, "unlink", unlink)
    setup_file.wipe(path)
    assert seen == [b"\0" * len(WIFI_PASSWORD)]
    assert not path.exists()
    setup_file.wipe(path)  # Missing is fine.


# ---------------------------------------------------------------- import on the wall

def test_import_encrypts_every_secret(config: Config):
    db.init_db(config.db_path)
    box = SecretBox.from_file(config.key_path)
    with db.connect(config.db_path) as conn:
        added = setup_file.import_setup(conn, box, setup_file.check(sample()))
    assert added == {"people": 2, "calendars": 3}
    no_secrets(config.db_path.read_bytes().decode("latin-1"))
    with db.connect(config.db_path) as conn:
        sources = {r["name"]: r for r in repo.list_source_rows(conn)}
        accounts = repo.list_accounts(conn)
        people = {p["name"]: p for p in repo.list_people(conn)}
        assert box.decrypt(sources["Jordan"]["remote_ref"]) == LINK
        assert sources["Jordan"]["person_id"] == people["Jordan"]["id"]
        assert sources["Personal"]["person_id"] == people["Alex"]["id"]
        assert not sources["Work"]["enabled"]
        assert {(a["provider"], a["auth_type"]) for a in accounts} == {("proton", "password"), ("ics", "share_link")}
        proton = repo.get_account_row(conn, next(a["id"] for a in accounts if a["provider"] == "proton"))
        assert box.decrypt(proton["secret"]) == SESSION


def test_import_reuses_people_by_name(config: Config):
    db.init_db(config.db_path)
    box = SecretBox.from_file(config.key_path)
    with db.connect(config.db_path) as conn:
        repo.add_person(conn, "Alex", "teal", None)
        added = setup_file.import_setup(conn, box, setup_file.check(sample()))
        assert added["people"] == 1
        assert [p["name"] for p in repo.list_people(conn)] == ["Alex", "Jordan"]


def test_server_imports_the_file_at_start_and_wipes_it(config: Config):
    setup_file.write_private(config.setup_path, setup_file.dumps(dict(sample(), wifi=None)))
    with TestClient(create_app(config, network=NetworkService(None, None))) as c:
        assert [p["name"] for p in c.get("/api/people").json()] == ["Alex", "Jordan"]
        body = c.get("/api/sources").text
        assert len(c.get("/api/sources").json()) == 3
        no_secrets(body)
    assert not config.setup_path.exists()


def test_server_wipes_a_bad_file_and_starts_empty(config: Config, caplog: pytest.LogCaptureFixture):
    config.setup_path.parent.mkdir(parents=True, exist_ok=True)
    config.setup_path.write_text('{"format": 1, "people": "' + WIFI_PASSWORD + '"}')
    with TestClient(create_app(config, network=NetworkService(None, None))) as c:
        assert c.get("/api/people").json() == []
    assert not config.setup_path.exists()
    no_secrets(caplog.text)


# ---------------------------------------------------------------- export in setup mode

def setup_config(config: Config, token: str | None) -> Config:
    return Config(db_path=config.db_path, key_path=config.key_path, host=config.host, port=config.port,
                  static_dir=config.static_dir, usb_dir=config.usb_dir, setup_token=token)


def signed_in(cfg: Config) -> None:
    """What the sign-in screens leave in the helper's database after Proton and a share link."""
    db.init_db(cfg.db_path)
    box = SecretBox.from_file(cfg.key_path)
    with db.connect(cfg.db_path) as conn:
        alex = repo.add_person(conn, "Alex", "blue", None)["id"]
        account = repo.add_proton_account(conn, "alex@proton.me", box.encrypt(SESSION))
        repo.insert_source(conn, account, alex, "Personal", box.encrypt("cal-1"))
        repo.insert_source(conn, repo.ics_account(conn, "share_link"), None, "Club", box.encrypt(LINK))


def test_export_needs_the_token(config: Config):
    cfg = setup_config(config, "one-time-token")
    signed_in(cfg)
    with TestClient(create_app(cfg, network=NetworkService(None, None))) as c:
        assert c.get("/api/setup/export").status_code == 404
        assert c.get("/api/setup/export", headers={"X-Setup-Token": "wrong"}).status_code == 404
        answer = c.get("/api/setup/export", headers={"X-Setup-Token": "one-time-token"})
    assert answer.status_code == 200
    data = setup_file.check(answer.json())
    assert data["people"] == [{"key": data["people"][0]["key"], "name": "Alex", "color": "blue"}]
    proton, links = data["accounts"]
    assert proton["secret"] == SESSION and proton["sources"][0]["person"] == data["people"][0]["key"]
    assert links["sources"][0]["remote_ref"] == LINK and links["sources"][0]["person"] is None


def test_export_does_not_exist_on_a_wall(client: TestClient):
    assert client.get("/api/setup/export", headers={"X-Setup-Token": ""}).status_code == 404
    assert client.get("/api/setup/export", headers={"X-Setup-Token": "anything"}).status_code == 404


def test_setup_mode_lets_only_the_installer_window_call(config: Config):
    cfg = setup_config(config, "one-time-token")
    with TestClient(create_app(cfg, network=NetworkService(None, None))) as c:
        ok = c.get("/api/people", headers={"Origin": "tauri://localhost"})
        other = c.get("/api/people", headers={"Origin": "https://example.com"})
    assert ok.headers.get("access-control-allow-origin") == "tauri://localhost"
    assert "access-control-allow-origin" not in other.headers


def test_export_then_first_boot_then_start_round_trip(config: Config, tmp_path: Path):
    helper = setup_config(Config(db_path=tmp_path / "helper" / "opencal.db", key_path=tmp_path / "helper" / "secret.key",
                                 host="127.0.0.1", port=0, static_dir=config.static_dir), "t")
    signed_in(helper)
    with TestClient(create_app(helper, network=NetworkService(None, None))) as c:
        exported = c.get("/api/setup/export", headers={"X-Setup-Token": "t"}).json()
    exported["wifi"] = {"ssid": "Park home", "password": WIFI_PASSWORD, "hidden": False}
    boot = tmp_path / "boot" / "opencal-setup.json"
    boot.parent.mkdir()
    boot.write_bytes(setup_file.dumps(exported))

    assert firstboot.run(boot, config.setup_path.parent, tmp_path / "nm") == "applied"
    with TestClient(create_app(config, network=NetworkService(None, None))) as c:
        assert [p["name"] for p in c.get("/api/people").json()] == ["Alex"]
        assert {s["name"] for s in c.get("/api/sources").json()} == {"Personal", "Club"}
    assert not boot.exists() and not config.setup_path.exists()


# ---------------------------------------------------------------- first boot

def test_first_boot_writes_wifi_and_moves_the_rest(tmp_path: Path):
    boot = tmp_path / "boot" / "opencal-setup.json"
    boot.parent.mkdir()
    boot.write_bytes(setup_file.dumps(sample()))
    data, nm = tmp_path / "data", tmp_path / "nm"

    assert firstboot.run(boot, data, nm) == "applied"

    assert not boot.exists()
    keyfile = nm / firstboot.WIFI_FILE
    assert stat.S_IMODE(keyfile.stat().st_mode) == 0o600
    text = keyfile.read_text()
    assert f"psk={WIFI_PASSWORD}" in text and "key-mgmt=wpa-psk" in text
    assert "ssid=80;97;114;107;32;104;111;109;101;" in text
    moved = data / "setup.json"
    assert stat.S_IMODE(moved.stat().st_mode) == 0o600
    assert stat.S_IMODE(data.stat().st_mode) == 0o700
    rest = json.loads(moved.read_text())
    assert rest["wifi"] is None and len(rest["accounts"]) == 2


def test_first_boot_with_wifi_only_leaves_no_data_file(tmp_path: Path):
    boot = tmp_path / "opencal-setup.json"
    boot.write_bytes(setup_file.dumps({"format": 1, "wifi": {"ssid": "Library guest", "password": None},
                                       "people": [], "accounts": []}))
    assert firstboot.run(boot, tmp_path / "data", tmp_path / "nm") == "applied"
    text = (tmp_path / "nm" / firstboot.WIFI_FILE).read_text()
    assert "wifi-security" not in text
    assert not (tmp_path / "data").exists()


def test_first_boot_wipes_a_bad_file(tmp_path: Path):
    boot = tmp_path / "opencal-setup.json"
    boot.write_text('{"format": 1, "wifi": {"ssid": "x", "password": "' + WIFI_PASSWORD + '"}, "people": 5}')
    result = firstboot.run(boot, tmp_path / "data", tmp_path / "nm")
    assert result.startswith("not used")
    no_secrets(result)
    assert not boot.exists() and not (tmp_path / "nm").exists()


def test_first_boot_without_a_file_does_nothing(tmp_path: Path):
    assert firstboot.run(tmp_path / "missing.json", tmp_path / "data", tmp_path / "nm") == "none"


def test_keyfile_escapes_a_password_that_could_break_lines():
    text = firstboot.wifi_keyfile({"ssid": "a", "password": " p\nx=1\\", "hidden": True})
    assert "psk=\\sp\\nx=1\\\\" in text
    assert "hidden=true" in text
    assert "\nx=1" not in text
