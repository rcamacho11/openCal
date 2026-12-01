"""Proton's SRP-6a variant: hash the password, then build the client proof.

This follows Proton's open source `go-srp`. Numbers are little-endian,
the hash is `expand_hash` (four SHA-512 blocks, 2048 bits), and passwords
are hashed with bcrypt and a salt ending in "proton" (auth versions 3 and 4).
"""

from __future__ import annotations

import base64
import hashlib
import secrets
from dataclasses import dataclass

import bcrypt

BITS = 2048
WIDTH = BITS // 8
GENERATOR = 2

_STD = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
_BCRYPT = b"./ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789"


class SrpError(Exception):
    """The server's SRP values are unusable. Never carries the password."""


def expand_hash(data: bytes) -> bytes:
    return b"".join(hashlib.sha512(data + bytes([i])).digest() for i in range(4))


def bcrypt_b64(data: bytes) -> bytes:
    """Base64 in bcrypt's alphabet, without padding."""
    return base64.b64encode(data).rstrip(b"=").translate(bytes.maketrans(_STD, _BCRYPT))


def _to_int(data: bytes) -> int:
    return int.from_bytes(data, "little")


def _to_bytes(number: int) -> bytes:
    return number.to_bytes(WIDTH, "little")


def read_modulus(signed_modulus: str) -> bytes:
    """Take the base64 modulus out of Proton's PGP signed cleartext message.

    The signature itself is not checked yet. TLS already protects the value
    in transit; checking Proton's modulus key is a planned hardening step.
    """
    lines = signed_modulus.replace("\r\n", "\n").split("\n")
    try:
        start = lines.index("-----BEGIN PGP SIGNED MESSAGE-----")
        body_start = lines.index("", start) + 1
        end = lines.index("-----BEGIN PGP SIGNATURE-----", body_start)
    except ValueError:
        raise SrpError("Proton sent a modulus in an unexpected format") from None
    body = "".join(line.strip() for line in lines[body_start:end])
    modulus = base64.b64decode(body)
    if len(modulus) != WIDTH:
        raise SrpError("Proton sent a modulus of the wrong size")
    return modulus


def hash_password(password: str, salt_b64: str, modulus: bytes, version: int = 4) -> bytes:
    if version not in (3, 4):
        raise SrpError("This Proton account uses an old sign-in version openCal does not support")
    salt = base64.b64decode(salt_b64) + b"proton"
    hashed = bcrypt.hashpw(password.encode(), b"$2y$10$" + bcrypt_b64(salt)[:22])
    return expand_hash(hashed + modulus)


def key_passphrase(password: str, key_salt_b64: str) -> str:
    """The passphrase that unlocks the user's private keys."""
    salt = bcrypt_b64(base64.b64decode(key_salt_b64))[:22]
    return bcrypt.hashpw(password.encode(), b"$2y$10$" + salt)[29:].decode()


@dataclass(frozen=True)
class Proofs:
    client_ephemeral: bytes
    client_proof: bytes
    expected_server_proof: bytes


def make_proofs(
    hashed_password: bytes,
    modulus_bytes: bytes,
    server_ephemeral_bytes: bytes,
    client_secret: int | None = None,
) -> Proofs:
    modulus = _to_int(modulus_bytes)
    if modulus.bit_length() != BITS:
        raise SrpError("Proton sent a modulus of the wrong size")
    modulus_minus_one = modulus - 1
    multiplier = _to_int(expand_hash(_to_bytes(GENERATOR) + modulus_bytes)) % modulus
    server_ephemeral = _to_int(server_ephemeral_bytes)
    if not 1 < multiplier < modulus_minus_one:
        raise SrpError("Proton sent unusable SRP values")
    if not 1 < server_ephemeral < modulus_minus_one:
        raise SrpError("Proton sent unusable SRP values")
    x = _to_int(hashed_password)

    while True:
        secret = client_secret if client_secret is not None else secrets.randbelow(modulus_minus_one - BITS * 2) + BITS * 2
        client_ephemeral = pow(GENERATOR, secret, modulus)
        scrambler = _to_int(expand_hash(_to_bytes(client_ephemeral) + _to_bytes(server_ephemeral)))
        if scrambler != 0:
            break
        if client_secret is not None:
            raise SrpError("Proton sent unusable SRP values")

    base = (server_ephemeral - multiplier * pow(GENERATOR, x, modulus)) % modulus
    exponent = (scrambler * x + secret) % modulus_minus_one
    shared = pow(base, exponent, modulus)

    a, b, s = _to_bytes(client_ephemeral), _to_bytes(server_ephemeral), _to_bytes(shared)
    client_proof = expand_hash(a + b + s)
    server_proof = expand_hash(a + client_proof + s)
    return Proofs(a, client_proof, server_proof)
