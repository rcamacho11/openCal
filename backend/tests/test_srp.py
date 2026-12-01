"""Proton's SRP variant, checked against an independent server-side calculation."""

from __future__ import annotations

import base64
import re
import secrets

import pytest

from opencal.proton.srp import (
    WIDTH,
    SrpError,
    bcrypt_b64,
    expand_hash,
    hash_password,
    key_passphrase,
    make_proofs,
    read_modulus,
)


def _lint(b: bytes) -> int:
    return int.from_bytes(b, "little")


def _lbytes(n: int) -> bytes:
    return n.to_bytes(WIDTH, "little")


def test_expand_hash_is_four_sha512_blocks() -> None:
    assert len(expand_hash(b"x")) == 256
    assert expand_hash(b"x") != expand_hash(b"y")


def test_bcrypt_b64_uses_bcrypt_alphabet() -> None:
    assert bcrypt_b64(bytes(range(10)) + b"proton") == b"..CA.uOD/eaGAV/wZ1PtZe"


def test_read_modulus_takes_the_signed_body(proton_prime: int) -> None:
    modulus = _lbytes(proton_prime)
    message = ("-----BEGIN PGP SIGNED MESSAGE-----\r\nHash: SHA256\r\n\r\n"
               + base64.b64encode(modulus).decode()
               + "\r\n-----BEGIN PGP SIGNATURE-----\r\n\r\nabc\r\n-----END PGP SIGNATURE-----\r\n")
    assert read_modulus(message) == modulus


def test_read_modulus_rejects_other_text() -> None:
    with pytest.raises(SrpError):
        read_modulus("not a signed message")


def test_old_password_versions_are_refused() -> None:
    with pytest.raises(SrpError):
        hash_password("pw", base64.b64encode(b"0123456789").decode(), b"\x01" * WIDTH, version=2)


def test_proofs_match_an_independent_server(proton_prime: int) -> None:
    modulus = _lbytes(proton_prime)
    salt = base64.b64encode(b"0123456789").decode()
    x = _lint(hash_password("hunter2 but longer", salt, modulus))
    verifier = pow(2, x, proton_prime)

    b = secrets.randbelow(proton_prime - 2) + 2
    k = _lint(expand_hash(_lbytes(2) + modulus)) % proton_prime
    server_ephemeral = (k * verifier + pow(2, b, proton_prime)) % proton_prime

    proofs = make_proofs(hash_password("hunter2 but longer", salt, modulus), modulus, _lbytes(server_ephemeral))

    a = proofs.client_ephemeral
    u = _lint(expand_hash(a + _lbytes(server_ephemeral)))
    shared = pow(_lint(a) * pow(verifier, u, proton_prime) % proton_prime, b, proton_prime)
    expected_client = expand_hash(a + _lbytes(server_ephemeral) + _lbytes(shared))
    assert proofs.client_proof == expected_client
    assert proofs.expected_server_proof == expand_hash(a + expected_client + _lbytes(shared))


def test_wrong_password_gives_a_different_proof(proton_prime: int) -> None:
    modulus = _lbytes(proton_prime)
    salt = base64.b64encode(b"0123456789").decode()
    server = _lbytes(pow(2, 12345, proton_prime))
    right = make_proofs(hash_password("right", salt, modulus), modulus, server, client_secret=99999)
    wrong = make_proofs(hash_password("wrong", salt, modulus), modulus, server, client_secret=99999)
    assert right.client_proof != wrong.client_proof


def test_unusable_server_values_are_refused(proton_prime: int) -> None:
    modulus = _lbytes(proton_prime)
    with pytest.raises(SrpError):
        make_proofs(b"\x01" * WIDTH, modulus, _lbytes(1))
    with pytest.raises(SrpError):
        make_proofs(b"\x01" * WIDTH, b"\x01" * WIDTH, _lbytes(5))


def test_key_passphrase_is_the_bcrypt_hash_part() -> None:
    passphrase = key_passphrase("pw", base64.b64encode(b"0123456789abcdef").decode())
    assert len(passphrase) == 31
    assert re.fullmatch(r"[./A-Za-z0-9]{31}", passphrase)
