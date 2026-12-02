"""Tests for sync.py, driving `Syncer` directly with a fake provider.

Covers the sync.py cases in docs/testing.md: unchanged data is skipped,
changed data replaces events in one transaction, a failure keeps the old
events, and error text never contains the URL. Also the run log (keep the
last 200) and the loop timing (FR-10, FR-14).
"""

from __future__ import annotations

import asyncio
import logging
import sqlite3
from datetime import datetime, timedelta, timezone
from pathlib import Path

import pytest

from opencal import db, repo, sync
from opencal.providers.base import CalendarProvider, ProviderError, ReconnectNeeded, Source
from opencal.settings import load_settings, save_settings
from opencal.sync import PARSE_FAILED, UNEXPECTED, Syncer

LINK = "https://calendar.example.test/feed/AbCsecret.ics?key=s3cretKey"


def _ics(*titles: str) -> bytes:
    """One timed event per title, on consecutive days from tomorrow at 15:00 UTC."""
    base = datetime.now(timezone.utc).replace(hour=15, minute=0, second=0, microsecond=0)
    lines = ["BEGIN:VCALENDAR", "VERSION:2.0"]
    for day, title in enumerate(titles, start=1):
        start = base + timedelta(days=day)
        lines += ["BEGIN:VEVENT", f"UID:{title}@test", "DTSTAMP:20260101T000000Z",
                  f"DTSTART:{start:%Y%m%dT%H%M%SZ}", f"DTEND:{start + timedelta(hours=1):%Y%m%dT%H%M%SZ}",
                  f"SUMMARY:{title}", "END:VEVENT"]
    lines.append("END:VCALENDAR")
    return ("\r\n".join(lines) + "\r\n").encode()


class FakeFeed(CalendarProvider):
    """Returns `data`, or raises `error` if set. Counts fetches."""

    kind = "fake"

    def __init__(self, data: bytes = b"") -> None:
        self.data = data
        self.error: BaseException | None = None
        self.fetches = 0

    async def fetch(self, source: Source) -> bytes:
        self.fetches += 1
        if self.error is not None:
            raise self.error
        return self.data


class FakeProviders:
    """Stands in for `Providers`: every source reads from one feed, no secrets involved."""

    def __init__(self, feed: FakeFeed) -> None:
        self.feed = feed

    def for_source(self, row: sqlite3.Row, account: sqlite3.Row) -> CalendarProvider:
        return self.feed

    def source(self, row: sqlite3.Row, timezone: str | None) -> Source:
        return Source(row["id"], LINK, timezone)

    def changed_session(self, provider: CalendarProvider) -> str | None:
        return None


@pytest.fixture
def db_path(tmp_path: Path) -> Path:
    path = tmp_path / "opencal.db"
    db.init_db(path)
    return path


@pytest.fixture
def feed() -> FakeFeed:
    return FakeFeed(_ics("Dentist"))


@pytest.fixture
def syncer(db_path: Path, feed: FakeFeed) -> Syncer:
    return Syncer(db_path, FakeProviders(feed))  # type: ignore[arg-type]


def _add_source(db_path: Path, enabled: bool = True) -> int:
    with db.connect(db_path) as conn:
        account = repo.ics_account(conn, "share_link")
        source_id = repo.insert_source(conn, account, None, "Family", "encrypted-ref")
        if not enabled:
            repo.update_source(conn, source_id, {"enabled": False})
        return source_id


def _sync(syncer: Syncer, source_id: int) -> str:
    return asyncio.run(syncer.sync_source(source_id))


def _titles(db_path: Path, source_id: int) -> list[str]:
    with db.connect(db_path) as conn:
        rows = conn.execute("SELECT title FROM event WHERE source_id = ? ORDER BY starts_at", (source_id,))
        return [r["title"] for r in rows]


def _source(db_path: Path, source_id: int) -> sqlite3.Row:
    with db.connect(db_path) as conn:
        return repo.get_source_row(conn, source_id)


def _runs(db_path: Path, source_id: int) -> list[sqlite3.Row]:
    with db.connect(db_path) as conn:
        return conn.execute("SELECT * FROM sync_run WHERE source_id = ? ORDER BY id", (source_id,)).fetchall()


# ---------------------------------------------------------------- unchanged data is skipped

def test_first_sync_stores_events(syncer: Syncer, db_path: Path) -> None:
    source_id = _add_source(db_path)
    assert _sync(syncer, source_id) == "ok"
    assert _titles(db_path, source_id) == ["Dentist"]
    row = _source(db_path, source_id)
    assert row["sync_key"] and row["last_synced_at"] and row["last_error"] is None
    assert syncer.version == 1


def test_unchanged_data_is_skipped(syncer: Syncer, db_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    source_id = _add_source(db_path)
    _sync(syncer, source_id)
    with db.connect(db_path) as conn:
        ids = [r["id"] for r in conn.execute("SELECT id FROM event")]

    def no_parse(*args, **kwargs):
        raise AssertionError("unchanged data must not be parsed again")

    monkeypatch.setattr(sync, "parse_occurrences", no_parse)
    assert _sync(syncer, source_id) == "unchanged"
    with db.connect(db_path) as conn:
        assert [r["id"] for r in conn.execute("SELECT id FROM event")] == ids
    assert syncer.version == 1
    assert [r["status"] for r in _runs(db_path, source_id)] == ["ok", "unchanged"]


# ---------------------------------------------------------------- changed data replaces events

def test_changed_data_replaces_events(syncer: Syncer, feed: FakeFeed, db_path: Path) -> None:
    source_id = _add_source(db_path)
    _sync(syncer, source_id)
    feed.data = _ics("Piano", "Soccer")
    assert _sync(syncer, source_id) == "ok"
    assert _titles(db_path, source_id) == ["Piano", "Soccer"]
    assert syncer.version == 2


def test_replaced_events_never_reuse_an_old_id(syncer: Syncer, feed: FakeFeed, db_path: Path) -> None:
    """An id the screen still holds from before a sync must not now name a different event.

    Found against real Proton (issue #21): after a sync, id 646 went from one
    event to another, so a delete could have removed the wrong event.
    """
    source_id = _add_source(db_path)
    feed.data = _ics("Dentist", "Piano")
    _sync(syncer, source_id)
    with db.connect(db_path) as conn:
        old_ids = {r["id"] for r in conn.execute("SELECT id FROM event")}

    feed.data = _ics("Soccer")
    _sync(syncer, source_id)
    with db.connect(db_path) as conn:
        new_ids = {r["id"] for r in conn.execute("SELECT id FROM event")}

    assert new_ids and not new_ids & old_ids


def test_replace_is_one_transaction(syncer: Syncer, feed: FakeFeed, db_path: Path,
                                    monkeypatch: pytest.MonkeyPatch) -> None:
    """If storing the new events breaks halfway, the old events are all still there."""
    source_id = _add_source(db_path)
    _sync(syncer, source_id)
    key = _source(db_path, source_id)["sync_key"]

    real_parse = sync.parse_occurrences

    def breaks_halfway(*args, **kwargs):
        def gen():
            occurrences = real_parse(*args, **kwargs)
            yield occurrences[0]
            raise RuntimeError("disk full")
        return gen()

    monkeypatch.setattr(sync, "parse_occurrences", breaks_halfway)
    feed.data = _ics("Piano", "Soccer")
    with pytest.raises(RuntimeError):
        _sync(syncer, source_id)
    assert _titles(db_path, source_id) == ["Dentist"]
    assert _source(db_path, source_id)["sync_key"] == key


def test_other_sources_keep_their_events(syncer: Syncer, feed: FakeFeed, db_path: Path) -> None:
    first, second = _add_source(db_path), _add_source(db_path)
    _sync(syncer, first)
    feed.data = _ics("Piano")
    _sync(syncer, second)
    assert _titles(db_path, first) == ["Dentist"]
    assert _titles(db_path, second) == ["Piano"]


# ---------------------------------------------------------------- a failure keeps the old events (FR-13)

def test_fr13_failure_keeps_old_events(syncer: Syncer, feed: FakeFeed, db_path: Path) -> None:
    source_id = _add_source(db_path)
    _sync(syncer, source_id)
    good = _source(db_path, source_id)

    feed.error = ProviderError("Could not reach the calendar server")
    assert _sync(syncer, source_id) == "failed"

    assert _titles(db_path, source_id) == ["Dentist"]
    row = _source(db_path, source_id)
    assert row["last_error"] == "Could not reach the calendar server"
    assert row["last_synced_at"] == good["last_synced_at"]  # still the last good sync
    assert row["sync_key"] == good["sync_key"]
    last = _runs(db_path, source_id)[-1]
    assert (last["status"], last["message"]) == ("failed", "Could not reach the calendar server")
    assert last["finished_at"]
    assert syncer.version == 1


def test_next_good_sync_clears_the_error(syncer: Syncer, feed: FakeFeed, db_path: Path) -> None:
    source_id = _add_source(db_path)
    feed.error = ProviderError("Timed out fetching the calendar")
    _sync(syncer, source_id)
    feed.error = None
    assert _sync(syncer, source_id) == "ok"
    assert _source(db_path, source_id)["last_error"] is None


def test_garbage_data_keeps_old_events(syncer: Syncer, feed: FakeFeed, db_path: Path) -> None:
    source_id = _add_source(db_path)
    _sync(syncer, source_id)
    feed.data = b"BEGIN:VCALENDAR\r\nnonsense with private notes"
    assert _sync(syncer, source_id) == "failed"
    assert _titles(db_path, source_id) == ["Dentist"]
    assert _source(db_path, source_id)["last_error"] == PARSE_FAILED


def test_reconnect_needed_flags_the_account(syncer: Syncer, feed: FakeFeed, db_path: Path) -> None:
    source_id = _add_source(db_path)
    _sync(syncer, source_id)
    feed.error = ReconnectNeeded("Sign in to Proton again")
    assert _sync(syncer, source_id) == "failed"
    assert _titles(db_path, source_id) == ["Dentist"]
    assert _source(db_path, source_id)["account_status"] == "reconnect_needed"

    feed.error = None
    _sync(syncer, source_id)
    assert _source(db_path, source_id)["account_status"] == "ok"


# ---------------------------------------------------------------- error text never contains the URL

def test_unexpected_error_never_stores_or_logs_the_url(syncer: Syncer, feed: FakeFeed, db_path: Path,
                                                        caplog: pytest.LogCaptureFixture) -> None:
    """A library error that quotes the link must not reach the database or the log."""
    source_id = _add_source(db_path)
    _sync(syncer, source_id)
    feed.error = ValueError(f"bad response from {LINK}")

    with caplog.at_level(logging.DEBUG):
        assert _sync(syncer, source_id) == "failed"

    row = _source(db_path, source_id)
    assert row["last_error"] == UNEXPECTED
    assert _runs(db_path, source_id)[-1]["message"] == UNEXPECTED
    assert _titles(db_path, source_id) == ["Dentist"]
    assert "ValueError" in caplog.text  # still useful for debugging
    assert "AbCsecret" not in caplog.text and "s3cretKey" not in caplog.text


def test_chained_error_never_logs_the_url(syncer: Syncer, feed: FakeFeed, db_path: Path,
                                          caplog: pytest.LogCaptureFixture) -> None:
    source_id = _add_source(db_path)
    try:
        try:
            raise ConnectionError(f"could not open {LINK}")
        except ConnectionError as inner:
            raise RuntimeError("fetch failed") from inner
    except RuntimeError as outer:
        feed.error = outer

    with caplog.at_level(logging.DEBUG):
        _sync(syncer, source_id)
    assert "AbCsecret" not in caplog.text and "s3cretKey" not in caplog.text


# ---------------------------------------------------------------- run log

def test_every_pass_writes_a_run(syncer: Syncer, feed: FakeFeed, db_path: Path) -> None:
    source_id = _add_source(db_path)
    _sync(syncer, source_id)
    _sync(syncer, source_id)
    feed.error = ProviderError("Calendar server answered HTTP 500")
    _sync(syncer, source_id)
    runs = _runs(db_path, source_id)
    assert [r["status"] for r in runs] == ["ok", "unchanged", "failed"]
    assert all(r["started_at"] and r["finished_at"] for r in runs)


def test_only_the_last_200_runs_are_kept(syncer: Syncer, db_path: Path) -> None:
    source_id = _add_source(db_path)
    other = _add_source(db_path)
    with db.connect(db_path) as conn:
        conn.executemany("INSERT INTO sync_run (source_id, started_at, status) VALUES (?, 'x', 'ok')",
                         [(source_id,)] * 205 + [(other,)] * 3)
    _sync(syncer, source_id)
    assert len(_runs(db_path, source_id)) == 200
    assert _runs(db_path, source_id)[-1]["status"] == "ok"
    assert len(_runs(db_path, other)) == 3


# ---------------------------------------------------------------- the loop (FR-10, FR-14)

def test_sync_all_skips_disabled_sources(syncer: Syncer, feed: FakeFeed, db_path: Path) -> None:
    on = _add_source(db_path)
    off = _add_source(db_path, enabled=False)
    asyncio.run(syncer.sync_all())
    assert _titles(db_path, on) == ["Dentist"]
    assert _titles(db_path, off) == []
    assert feed.fetches == 1
    assert syncer.last_run and not syncer.running


def test_one_bad_source_does_not_stop_the_others(syncer: Syncer, db_path: Path,
                                                 monkeypatch: pytest.MonkeyPatch) -> None:
    first, second = _add_source(db_path), _add_source(db_path)
    providers = syncer.providers
    real_for_source = providers.for_source

    def for_source(row, account):
        if row["id"] == first:
            raise RuntimeError("broken provider")
        return real_for_source(row, account)

    monkeypatch.setattr(providers, "for_source", for_source)
    asyncio.run(syncer.sync_all())
    assert _source(db_path, first)["last_error"] == UNEXPECTED
    assert _titles(db_path, second) == ["Dentist"]


def test_fr10_loop_waits_refresh_minutes(syncer: Syncer, feed: FakeFeed, db_path: Path,
                                         monkeypatch: pytest.MonkeyPatch) -> None:
    _add_source(db_path)
    with db.connect(db_path) as conn:
        save_settings(conn, load_settings(conn).model_copy(update={"refresh_minutes": 7}))

    waits: list[float] = []
    real_wait_for = asyncio.wait_for

    async def record_wait(awaitable, timeout):
        waits.append(timeout)
        return await real_wait_for(awaitable, 0.01)

    monkeypatch.setattr(sync.asyncio, "wait_for", record_wait)

    async def run() -> None:
        task = asyncio.create_task(syncer.run_forever())
        while feed.fetches < 2:
            await asyncio.sleep(0.01)
        task.cancel()

    asyncio.run(run())
    assert waits[0] == 7 * 60


def test_fr14_request_sync_wakes_the_loop(syncer: Syncer, feed: FakeFeed, db_path: Path) -> None:
    _add_source(db_path)

    async def run() -> None:
        task = asyncio.create_task(syncer.run_forever())
        while feed.fetches < 1:
            await asyncio.sleep(0.01)
        syncer.request_sync()  # default interval is 5 minutes, so only the wake can cause this
        await asyncio.wait_for(_until(lambda: feed.fetches >= 2), timeout=2)
        task.cancel()

    asyncio.run(run())
    assert feed.fetches == 2


def test_loop_survives_a_failed_pass(syncer: Syncer, db_path: Path, monkeypatch: pytest.MonkeyPatch,
                                     caplog: pytest.LogCaptureFixture) -> None:
    passes = 0

    async def broken() -> None:
        nonlocal passes
        passes += 1
        raise RuntimeError(f"boom at {LINK}")

    monkeypatch.setattr(syncer, "sync_all", broken)

    async def run() -> None:
        task = asyncio.create_task(syncer.run_forever())
        await _until(lambda: passes >= 1)
        syncer.request_sync()
        await asyncio.wait_for(_until(lambda: passes >= 2), timeout=2)
        task.cancel()

    with caplog.at_level(logging.DEBUG):
        asyncio.run(run())
    assert passes >= 2
    assert "RuntimeError" in caplog.text and "s3cretKey" not in caplog.text


async def _until(check) -> None:
    while not check():
        await asyncio.sleep(0.01)
