"""HTTP API used by the Svelte UI.

Events, people and sources come back on the new tables in build plan steps 6 and 7.
"""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter

from . import db
from .config import Config
from .settings import Settings, load_settings, local_tz, save_settings
from .sync import Syncer
from .theme import theme_state


def build_router(config: Config, syncer: Syncer) -> APIRouter:
    router = APIRouter()

    def connect():
        return db.connect(config.db_path)

    @router.get("/status")
    def status():
        return {"sync_version": syncer.version, "syncing": syncer.running, "last_sync": syncer.last_run}

    @router.post("/sync", status_code=202)
    def sync_now():
        syncer.request_sync()
        return {"requested": True}

    @router.get("/settings")
    def get_settings() -> Settings:
        with connect() as conn:
            return load_settings(conn)

    @router.put("/settings")
    def put_settings(body: Settings) -> Settings:
        with connect() as conn:
            save_settings(conn, body)
        syncer.request_sync()
        return body

    @router.get("/theme")
    def theme():
        with connect() as conn:
            s = load_settings(conn)
        return theme_state(s.theme_mode, s.latitude, s.longitude, datetime.now(timezone.utc), local_tz(s))

    return router
