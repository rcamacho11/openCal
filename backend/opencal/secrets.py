"""Encrypts and decrypts stored secrets (share links, tokens) with Fernet.

The key lives in its own file next to the database, created on first run with
mode 0600 so only the service user can read it. Errors never include the key,
the plaintext or the ciphertext. See docs/security.md.
"""

from __future__ import annotations

import os
import stat
from pathlib import Path

from cryptography.fernet import Fernet, InvalidToken

KEY_FILE_MODE = 0o600


class SecretError(Exception):
    """A secret could not be decrypted, or the key file is unusable."""


def load_key(path: Path) -> bytes:
    """Return the key at `path`, creating it with mode 0600 if it doesn't exist."""
    path.parent.mkdir(parents=True, exist_ok=True)
    try:
        # O_EXCL makes creation atomic, and the mode is set at creation time,
        # so the key is never readable by others, not even for a moment.
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, KEY_FILE_MODE)
    except FileExistsError:
        _tighten(path)
        key = path.read_bytes().strip()
    else:
        key = Fernet.generate_key()
        with os.fdopen(fd, "wb") as f:
            f.write(key)
    _check(key)
    return key


def _tighten(path: Path) -> None:
    """Drop any group or other permissions that were added after creation."""
    mode = stat.S_IMODE(path.stat().st_mode)
    if mode != KEY_FILE_MODE:
        os.chmod(path, KEY_FILE_MODE)


def _check(key: bytes) -> None:
    try:
        Fernet(key)
    except (ValueError, TypeError):
        raise SecretError("The secret key file is not a valid key.") from None


class SecretBox:
    """Encrypts and decrypts text with one Fernet key."""

    def __init__(self, key: bytes) -> None:
        _check(key)
        self._fernet = Fernet(key)

    @classmethod
    def from_file(cls, path: Path) -> SecretBox:
        return cls(load_key(path))

    def encrypt(self, plaintext: str) -> str:
        return self._fernet.encrypt(plaintext.encode()).decode()

    def decrypt(self, token: str) -> str:
        try:
            return self._fernet.decrypt(token.encode()).decode()
        except InvalidToken:
            # `from None` keeps the token out of the traceback chain.
            raise SecretError(
                "A stored secret could not be decrypted. The key may have changed; "
                "reconnect the account."
            ) from None
