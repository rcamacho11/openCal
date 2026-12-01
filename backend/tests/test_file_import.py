"""Imported .ics files (FR-7)."""

from __future__ import annotations

import stat
from datetime import datetime, timedelta, timezone

from fastapi.testclient import TestClient

from opencal.config import Config
from opencal.providers.file_import import MAX_BYTES


def _ics(title: str) -> bytes:
    start = datetime.now(timezone.utc).replace(hour=9, minute=0, second=0, microsecond=0) + timedelta(days=1)
    return (
        "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:x@test\r\nDTSTAMP:20260101T000000Z\r\n"
        f"DTSTART:{start:%Y%m%dT%H%M%SZ}\r\nDTEND:{start + timedelta(hours=1):%Y%m%dT%H%M%SZ}\r\n"
        f"SUMMARY:{title}\r\nEND:VEVENT\r\nEND:VCALENDAR\r\n"
    ).encode()


def _titles(client: TestClient) -> list[str]:
    start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    params = {"start": f"{start:%Y-%m-%dT%H:%M:%SZ}", "end": f"{start + timedelta(days=7):%Y-%m-%dT%H:%M:%SZ}"}
    return [e["title"] for e in client.get("/api/events", params=params).json()]


def test_fr7_import_shows_events(client: TestClient, config: Config) -> None:
    response = client.post("/api/sources/import", params={"name": "Proton export"}, content=_ics("Dentist"))
    assert response.status_code == 201
    source = response.json()
    assert source["source_label"] == "Imported file" and source["imported_at"]
    assert source["can_write"] is False
    assert _titles(client) == ["Dentist"]

    saved = config.imports_dir / f"{source['id']}.ics"
    assert stat.S_IMODE(saved.stat().st_mode) == 0o600


def test_fr7_newer_file_replaces_the_old_one(client: TestClient) -> None:
    source = client.post("/api/sources/import", content=_ics("Dentist")).json()
    response = client.post(f"/api/sources/{source['id']}/import", content=_ics("Dentist (moved)"))
    assert response.status_code == 200
    assert _titles(client) == ["Dentist (moved)"]


def test_not_a_calendar_is_refused(client: TestClient) -> None:
    response = client.post("/api/sources/import", content=b"hello, not a calendar")
    assert response.status_code == 422
    assert client.get("/api/sources").json() == []


def test_too_large_is_refused(client: TestClient) -> None:
    response = client.post("/api/sources/import", content=b"x" * (MAX_BYTES + 1))
    assert response.status_code == 413


def test_only_file_sources_take_a_new_file(client: TestClient) -> None:
    source = client.post("/api/sources", json={"url": "demo:"}).json()
    assert client.post(f"/api/sources/{source['id']}/import", content=_ics("x")).status_code == 422


def test_deleting_the_source_deletes_the_file(client: TestClient, config: Config) -> None:
    source = client.post("/api/sources/import", content=_ics("Dentist")).json()
    assert client.delete(f"/api/sources/{source['id']}").status_code == 204
    assert not (config.imports_dir / f"{source['id']}.ics").exists()


def test_missing_file_fails_safely(client: TestClient, config: Config) -> None:
    source = client.post("/api/sources/import", content=_ics("Dentist")).json()
    (config.imports_dir / f"{source['id']}.ics").unlink()
    status = client.portal.call(client.app.state.syncer.sync_source, source["id"])
    assert status == "failed"
    assert _titles(client) == ["Dentist"]
    assert client.get("/api/sources").json()[0]["last_error"] == "The imported file is missing. Import it again."
