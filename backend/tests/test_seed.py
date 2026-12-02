"""`opencal.seed`: a dev household the API can show, reset on every run, never real data."""

from __future__ import annotations

from datetime import date, timedelta
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from opencal import seed as seed_mod
from opencal.config import Config
from opencal.demo import DEMO_PEOPLE
from opencal.main import create_app


def _week(client: TestClient) -> list[dict]:
    monday = date.today() - timedelta(days=date.today().weekday())
    end = monday + timedelta(days=7)
    return client.get(f"/api/events?start={monday}&end={end}").json()


def test_seed_fills_people_sources_and_events(config: Config) -> None:
    counts = seed_mod.seed(config)
    assert counts["people"] == len(DEMO_PEOPLE)
    assert counts["sources"] == len(DEMO_PEOPLE)
    assert counts["failed"] == 0

    with TestClient(create_app(config)) as client:
        people = client.get("/api/people").json()
        assert [p["name"] for p in people] == [name for name, _ in DEMO_PEOPLE]

        sources = client.get("/api/sources").json()
        assert {s["person_id"] for s in sources} == {p["id"] for p in people}
        assert all(s["source_label"] == "Imported file" and s["event_count"] > 0 for s in sources)

        events = _week(client)
        for person in people:
            mine = [e for e in events if e["person_id"] == person["id"]]
            assert mine, f"{person['name']} has nothing this week"
            assert any(e["all_day"] for e in mine), f"{person['name']} has no all-day event"
            assert any(e["repeating"] for e in mine), f"{person['name']} has no repeating event"


def test_seed_again_resets(config: Config) -> None:
    first = seed_mod.seed(config)
    (config.imports_dir / "stray.ics").write_text("left over")
    second = seed_mod.seed(config)
    assert second == first
    assert sorted(p.name for p in config.imports_dir.iterdir()) == [
        f"{i}.ics" for i in range(1, len(DEMO_PEOPLE) + 1)
    ]


def test_seed_refuses_the_real_data_dir(config: Config, tmp_path: Path,
                                        monkeypatch: pytest.MonkeyPatch) -> None:
    real = tmp_path / "real"
    real.mkdir()
    (real / "opencal.db").write_text("keep me")
    monkeypatch.setattr(seed_mod, "real_data_dir", lambda: real)
    real_config = Config(db_path=real / "opencal.db", key_path=real / "secret.key",
                         host=config.host, port=config.port, static_dir=config.static_dir)

    with pytest.raises(seed_mod.SeedRefused):
        seed_mod.seed(real_config)
    assert (real / "opencal.db").read_text() == "keep me"


def test_seeded_data_holds_no_links_or_secrets(config: Config) -> None:
    seed_mod.seed(config)
    for path in config.imports_dir.iterdir():
        text = path.read_text()
        assert "http" not in text and "webcal" not in text
    with TestClient(create_app(config)) as client:
        assert client.get("/api/accounts").json()[0]["auth_type"] == "file"
