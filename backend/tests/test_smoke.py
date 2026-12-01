"""The app starts, answers, and keeps to its safe defaults."""

from pathlib import Path

from fastapi.testclient import TestClient

from opencal.config import load_config


def test_app_starts_and_answers_status(client: TestClient) -> None:
    response = client.get("/api/status")
    assert response.status_code == 200


def test_database_is_created_in_data_dir(client: TestClient, data_dir: Path) -> None:
    assert (data_dir / "opencal.db").exists()


def test_root_explains_ui_not_built(client: TestClient) -> None:
    response = client.get("/")
    assert response.status_code == 200
    assert "make build" in response.text


def test_nfr7_listens_on_localhost_by_default(data_dir: Path) -> None:
    assert load_config().host == "127.0.0.1"


def test_api_docs_served(client: TestClient) -> None:
    assert client.get("/docs").status_code == 200
