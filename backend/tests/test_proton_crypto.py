"""OpenPGP helpers, including a passphrase-locked key like Proton's."""

from __future__ import annotations

import base64
from pathlib import Path

import pytest

from opencal.proton.crypto import CryptoError, Key, decrypt_card, encrypt_card, split_first_packet

LOCKED_KEY = (Path(__file__).parent / "fixtures" / "locked-test-key.asc").read_text()  # throwaway, passphrase "s3cret"


def test_locked_key_unlocks_with_its_passphrase() -> None:
    key = Key(LOCKED_KEY, "s3cret")
    key_packet, data = encrypt_card("BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n", key.cert)
    assert decrypt_card(key_packet, data, [key]) == "BEGIN:VCALENDAR\r\nEND:VCALENDAR\r\n"


def test_wrong_passphrase_fails_without_detail() -> None:
    with pytest.raises(CryptoError) as caught:
        Key(LOCKED_KEY, "wrong")
    assert "wrong" not in str(caught.value)


def test_cards_use_proton_packet_versions() -> None:
    """A key without the newer features gets a v3 key packet and v1 encrypted data, as Proton expects."""
    key = Key(LOCKED_KEY, "s3cret")
    key_packet, data = encrypt_card("hi", key.cert)
    assert base64.b64decode(key_packet)[0] & 0x3F == 1  # public-key encrypted session key packet
    assert base64.b64decode(data)[:1] == b"\xd2"  # symmetrically encrypted integrity protected data


def test_split_handles_old_format_headers() -> None:
    first, rest = split_first_packet(bytes([0x84, 0x02, 0xAA, 0xBB, 0xCC]))
    assert first == bytes([0x84, 0x02, 0xAA, 0xBB]) and rest == b"\xcc"


def test_split_rejects_non_openpgp() -> None:
    with pytest.raises(CryptoError):
        split_first_packet(b"plain text")
