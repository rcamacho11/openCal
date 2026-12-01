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
    for name in ("OPENCAL_DB", "OPENCAL_HOST", "OPENCAL_PORT", "OPENCAL_STATIC_DIR"):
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
    )


@pytest.fixture
def client(config: Config) -> Iterator[TestClient]:
    with TestClient(create_app(config)) as c:
        yield c
