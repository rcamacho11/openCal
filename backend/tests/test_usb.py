"""Calendar files on USB sticks (docs/backend.md, USB sticks)."""

from __future__ import annotations

import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from opencal.config import Config
from opencal.providers.file_import import MAX_BYTES
from opencal.usb import UsbError, UsbFiles

ICS = b"""BEGIN:VCALENDAR\r
VERSION:2.0\r
BEGIN:VEVENT\r
UID:a@test\r
DTSTAMP:20260101T000000Z\r
DTSTART;VALUE=DATE:20260902\r
SUMMARY:First day\r
END:VEVENT\r
BEGIN:VEVENT\r
UID:b@test\r
DTSTAMP:20260101T000000Z\r
DTSTART:20270612T150000Z\r
DTEND:20270612T160000Z\r
SUMMARY:Last day\r
END:VEVENT\r
END:VCALENDAR\r
"""


@pytest.fixture
def stick(config: Config) -> Path:
    """A plugged in stick, as the udev rule mounts it."""
    root = config.usb_dir / "sda1"
    (root / "calendars" / "school").mkdir(parents=True)
    (root / "school-events.ics").write_bytes(ICS)
    (root / "calendars" / "school" / "LEO-SOCCER.ICS").write_bytes(ICS)
    (root / "notes.txt").write_text("not a calendar")
    (root / "broken.ics").write_text("hello")
    return root


def _ids(files: UsbFiles) -> dict[str, str]:
    return {f["name"]: f["id"] for f in files.list()["files"]}


def test_nothing_plugged_in(config: Config) -> None:
    assert UsbFiles(config.usb_dir).list() == {"plugged_in": False, "files": []}


def test_finds_calendar_files_and_skips_the_rest(config: Config, stick: Path) -> None:
    listing = UsbFiles(config.usb_dir).list()
    assert listing["plugged_in"] is True
    assert sorted(f["name"] for f in listing["files"]) == ["LEO-SOCCER.ICS", "broken.ics", "school-events.ics"]
    for f in listing["files"]:
        assert len(f["id"]) == 16
        assert "/" not in f["id"] and "sda1" not in f["id"]
        assert f["too_big"] is False


def test_hidden_folders_links_and_deep_files_are_skipped(config: Config, stick: Path, tmp_path: Path) -> None:
    (stick / ".Trashes").mkdir()
    (stick / ".Trashes" / "old.ics").write_bytes(ICS)
    deep = stick / "a" / "b" / "c" / "d"
    deep.mkdir(parents=True)
    (deep / "too-deep.ics").write_bytes(ICS)
    (stick / "a" / "b" / "c" / "just-deep-enough.ics").write_bytes(ICS)
    outside = tmp_path / "outside.ics"
    outside.write_bytes(ICS)
    os.symlink(outside, stick / "link.ics")
    os.symlink(tmp_path, stick / "linked-folder")
    names = set(_ids(UsbFiles(config.usb_dir)))
    assert "just-deep-enough.ics" in names
    assert not names & {"old.ics", "too-deep.ics", "link.ics", "outside.ics"}


def test_big_files_are_marked_and_refused(config: Config, stick: Path) -> None:
    with (stick / "huge.ics").open("wb") as f:
        f.truncate(MAX_BYTES + 1)
    files = UsbFiles(config.usb_dir)
    huge = next(f for f in files.list()["files"] if f["name"] == "huge.ics")
    assert huge["too_big"] is True
    with pytest.raises(UsbError) as caught:
        files.read(huge["id"])
    assert caught.value.status == 413


def test_preview_counts_events_and_days(config: Config, stick: Path) -> None:
    files = UsbFiles(config.usb_dir)
    preview = files.preview(_ids(files)["school-events.ics"])
    assert preview == {"name": "school-events.ics", "events": 2, "first": "2026-09-02", "last": "2027-06-12"}


def test_unknown_or_unreadable_files(config: Config, stick: Path) -> None:
    files = UsbFiles(config.usb_dir)
    with pytest.raises(UsbError) as gone:
        files.preview("0" * 16)
    assert gone.value.status == 404
    with pytest.raises(UsbError) as broken:
        files.preview(_ids(files)["broken.ics"])
    assert broken.value.status == 422


def test_api_import_from_a_stick_copies_the_file(client: TestClient, stick: Path) -> None:
    listing = client.get("/api/usb/files").json()
    file_id = next(f["id"] for f in listing["files"] if f["name"] == "school-events.ics")
    assert client.get(f"/api/usb/files/{file_id}").json()["events"] == 2
    before = (stick / "school-events.ics").read_bytes()

    source = client.post("/api/sources/import/usb", json={"file_id": file_id, "name": "School events"})
    assert source.status_code == 201
    assert source.json()["name"] == "School events"
    assert source.json()["source_label"] != "Share link"
    assert (stick / "school-events.ics").read_bytes() == before

    broken = next(f["id"] for f in listing["files"] if f["name"] == "broken.ics")
    assert client.get(f"/api/usb/files/{broken}").status_code == 422
    assert client.post("/api/sources/import/usb", json={"file_id": broken}).status_code == 422
    assert client.post("/api/sources/import/usb", json={"file_id": "0" * 16}).status_code == 404
    assert client.post("/api/sources/import/usb", json={"file_id": "../../etc/passwd"}).status_code == 422
