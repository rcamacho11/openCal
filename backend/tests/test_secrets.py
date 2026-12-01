"""Secrets: encrypt and decrypt round trip, key file permissions, clean failures."""

from __future__ import annotations

import os
import stat
from pathlib import Path

import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient

from opencal.secrets import KEY_FILE_MODE, SecretBox, SecretError, load_key

SHARE_LINK = "https://calendar.proton.me/api/calendar/v1/url/abc123/calendar.ics?CacheKey=x&PassphraseKey=y"


def _mode(path: Path) -> int:
    return stat.S_IMODE(path.stat().st_mode)


def test_round_trip(tmp_path: Path) -> None:
    box = SecretBox.from_file(tmp_path / "secret.key")
    token = box.encrypt(SHARE_LINK)
    assert token != SHARE_LINK
    assert SHARE_LINK not in token
    assert box.decrypt(token) == SHARE_LINK


def test_round_trip_unicode_and_empty(tmp_path: Path) -> None:
    box = SecretBox.from_file(tmp_path / "secret.key")
    for value in ("", "Café ☕ 日本"):
        assert box.decrypt(box.encrypt(value)) == value


def test_key_file_created_on_first_run_with_mode_0600(tmp_path: Path) -> None:
    path = tmp_path / "nested" / "secret.key"
    load_key(path)
    assert path.exists()
    assert _mode(path) == KEY_FILE_MODE


def test_key_file_mode_ignores_umask(tmp_path: Path) -> None:
    old = os.umask(0)
    try:
        path = tmp_path / "secret.key"
        load_key(path)
    finally:
        os.umask(old)
    assert _mode(path) == KEY_FILE_MODE


def test_key_is_reused_across_runs(tmp_path: Path) -> None:
    path = tmp_path / "secret.key"
    token = SecretBox.from_file(path).encrypt(SHARE_LINK)
    assert SecretBox.from_file(path).decrypt(token) == SHARE_LINK


def test_loose_key_file_permissions_are_tightened(tmp_path: Path) -> None:
    path = tmp_path / "secret.key"
    load_key(path)
    os.chmod(path, 0o644)
    load_key(path)
    assert _mode(path) == KEY_FILE_MODE


def test_wrong_key_fails_cleanly(tmp_path: Path) -> None:
    token = SecretBox.from_file(tmp_path / "a.key").encrypt(SHARE_LINK)
    other = SecretBox.from_file(tmp_path / "b.key")
    with pytest.raises(SecretError) as excinfo:
        other.decrypt(token)
    assert excinfo.value.__cause__ is None
    assert excinfo.value.__suppress_context__
    _assert_no_secret_in(str(excinfo.value), token)


def test_tampered_token_fails_cleanly(tmp_path: Path) -> None:
    box = SecretBox.from_file(tmp_path / "secret.key")
    token = box.encrypt(SHARE_LINK)
    tampered = token[:-4] + ("AAAA" if not token.endswith("AAAA") else "BBBB")
    with pytest.raises(SecretError) as excinfo:
        box.decrypt(tampered)
    _assert_no_secret_in(str(excinfo.value), tampered)


def test_corrupt_key_file_fails_cleanly(tmp_path: Path) -> None:
    path = tmp_path / "secret.key"
    path.write_bytes(b"not a key")
    os.chmod(path, KEY_FILE_MODE)
    with pytest.raises(SecretError) as excinfo:
        load_key(path)
    assert "not a key" not in str(excinfo.value)


def test_key_file_holds_a_valid_fernet_key(tmp_path: Path) -> None:
    key = load_key(tmp_path / "secret.key")
    Fernet(key)  # raises if invalid


def test_app_creates_key_file_in_data_dir(client: TestClient, data_dir: Path) -> None:
    path = data_dir / "secret.key"
    assert path.exists()
    assert _mode(path) == KEY_FILE_MODE


def _assert_no_secret_in(message: str, token: str) -> None:
    assert SHARE_LINK not in message
    assert token not in message
