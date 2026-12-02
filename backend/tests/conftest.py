"""Shared fixtures. Every test gets its own data dir, so nothing touches real data."""

from __future__ import annotations

from collections.abc import Iterator
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from opencal.config import Config, load_config
from opencal.main import create_app


@pytest.fixture
def data_dir(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Path:
    monkeypatch.setenv("OPENCAL_DATA_DIR", str(tmp_path))
    for name in ("OPENCAL_DB", "OPENCAL_HOST", "OPENCAL_PORT", "OPENCAL_STATIC_DIR", "OPENCAL_USB_DIR",
                 "OPENCAL_NMCLI"):
        monkeypatch.delenv(name, raising=False)
    return tmp_path


@pytest.fixture
def config(data_dir: Path) -> Config:
    # Point static files at an empty dir so tests never depend on a frontend build.
    static = data_dir / "static"
    static.mkdir()
    cfg = load_config()
    return Config(
        db_path=cfg.db_path,
        key_path=cfg.key_path,
        host=cfg.host,
        port=cfg.port,
        static_dir=static,
        usb_dir=data_dir / "media",
    )


@pytest.fixture
def client(config: Config) -> Iterator[TestClient]:
    # No nmcli, so a Linux machine running the tests never touches its real Wi-Fi.
    from opencal.network import NetworkService

    with TestClient(create_app(config, network=NetworkService(None, None))) as c:
        yield c


# ---------------------------------------------------------------- Proton

@pytest.fixture(scope="session")
def proton_prime() -> int:
    """A 2048-bit prime for the fake Proton's SRP. One RSA-4096 factor is fast to make."""
    from cryptography.hazmat.primitives.asymmetric import rsa

    return rsa.generate_private_key(65537, 4096).private_numbers().p


@pytest.fixture
def fake_proton(proton_prime: int):
    from fake_proton import FakeProton

    return FakeProton(proton_prime)


@pytest.fixture
def proton_client(config: Config, fake_proton) -> Iterator[TestClient]:
    """The app wired to the fake Proton instead of the real one."""
    from fake_proton import BASE

    from opencal.proton.api import ProtonApi

    api = ProtonApi(fake_proton.client(), base=BASE)
    with TestClient(create_app(config, proton_api=api)) as c:
        yield c
