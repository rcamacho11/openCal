"""OpenPGP helpers for Proton keys and calendar cards, on top of pysequoia.

Proton stores each calendar event as small iCalendar "cards". An encrypted
card's data packet and its key packet are sent separately, so encrypting
here returns the two halves of one OpenPGP message.
"""

from __future__ import annotations

import base64

import pysequoia


class CryptoError(Exception):
    """A key could not be unlocked or a message could not be read. Never carries key material."""


class Key:
    """One private key, unlocked with its passphrase."""

    def __init__(self, armored: str, passphrase: str | None) -> None:
        try:
            self._tsk = pysequoia.Tsk.from_bytes(armored.encode())
        except Exception:
            raise CryptoError("A Proton key could not be read") from None
        self._passphrase = passphrase
        self.cert = self._tsk.extract_certificate()
        # Fail now, not at first use, if the passphrase is wrong.
        self._decryptor()

    def _call(self, method):
        try:
            return method(self._passphrase)
        except RuntimeError as exc:
            if "not encrypted" in str(exc):
                return method()
            raise CryptoError("A Proton key could not be unlocked") from None
        except Exception:
            raise CryptoError("A Proton key could not be unlocked") from None

    def _decryptor(self):
        return self._call(self._tsk.decryptor)

    def signer(self):
        return self._call(self._tsk.signer)

    def decrypt(self, message: bytes) -> bytes:
        try:
            return pysequoia.decrypt(message, decryptor=self._decryptor()).bytes
        except CryptoError:
            raise
        except Exception:
            raise CryptoError("A Proton message could not be decrypted") from None


def decrypt_any(message: bytes, keys: list[Key]) -> bytes:
    """Decrypt with whichever key fits. Proton keeps old keys around after rotation."""
    for key in keys:
        try:
            return key.decrypt(message)
        except CryptoError:
            continue
    raise CryptoError("No Proton key could decrypt this message")


def decrypt_armored_text(armored: str, keys: list[Key]) -> str:
    return decrypt_any(armored.encode(), keys).decode()


def decrypt_card(key_packet_b64: str, data_b64: str, keys: list[Key]) -> str:
    message = base64.b64decode(key_packet_b64) + base64.b64decode(data_b64)
    return decrypt_any(message, keys).decode()


def split_first_packet(message: bytes) -> tuple[bytes, bytes]:
    """Split a binary OpenPGP message into its first packet and the rest."""
    if not message or not message[0] & 0x80:
        raise CryptoError("Not an OpenPGP message")
    tag_byte = message[0]
    if tag_byte & 0x40:  # new format
        first = message[1]
        if first < 192:
            header, length = 2, first
        elif first < 224:
            header, length = 3, ((first - 192) << 8) + message[2] + 192
        elif first == 255:
            header, length = 6, int.from_bytes(message[2:6], "big")
        else:
            raise CryptoError("Unexpected partial length on a key packet")
    else:  # old format
        length_type = tag_byte & 0x03
        if length_type == 0:
            header, length = 2, message[1]
        elif length_type == 1:
            header, length = 3, int.from_bytes(message[1:3], "big")
        elif length_type == 2:
            header, length = 5, int.from_bytes(message[1:5], "big")
        else:
            raise CryptoError("Unexpected indeterminate length on a key packet")
    end = header + length
    return message[:end], message[end:]


def encrypt_card(text: str, cert) -> tuple[str, str]:
    """Encrypt a card to a calendar key. Returns (key packet, data packet), base64."""
    try:
        message = pysequoia.encrypt(text.encode(), recipients=[cert], armor=False)
    except Exception:
        raise CryptoError("A calendar event could not be encrypted") from None
    key_packet, data = split_first_packet(message)
    return base64.b64encode(key_packet).decode(), base64.b64encode(data).decode()


def sign_detached(text: str, key: Key) -> str:
    try:
        signature = pysequoia.sign(key.signer(), text.encode(), mode=pysequoia.SignatureMode.DETACHED)
    except CryptoError:
        raise
    except Exception:
        raise CryptoError("A calendar event could not be signed") from None
    return signature.decode() if isinstance(signature, bytes) else signature
