"""User settings, stored as JSON values in the setting table."""

from __future__ import annotations

import json
import sqlite3
from datetime import datetime, tzinfo
from typing import Literal
from zoneinfo import ZoneInfo

from pydantic import BaseModel, Field, ValidationError, field_validator


class Settings(BaseModel):
    theme_mode: Literal["auto", "light", "dark"] = "auto"
    # Used for sunrise/sunset in auto theme. Without it: light 07:00-19:00.
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    # IANA name, e.g. "America/New_York". Empty means the device's time zone.
    timezone: str | None = None
    # The town from the list in places.py, when the location came from it. None for typed coordinates.
    place_id: int | None = None
    # Set automatically: look the location up from the internet address (places.py).
    location_auto: bool = False
    # When Set automatically last checked, UTC.
    location_checked_at: str | None = None
    refresh_minutes: int = Field(default=5, ge=1, le=1440)
    week_start: Literal[0, 1] = 0  # 0 = Sunday, 1 = Monday

    @field_validator("timezone")
    @classmethod
    def _valid_timezone(cls, value: str | None) -> str | None:
        if not value:
            return None
        try:
            ZoneInfo(value)
        except Exception:
            raise ValueError(f"Unknown time zone: {value}") from None
        return value


def load_settings(conn: sqlite3.Connection) -> Settings:
    stored = {}
    for row in conn.execute("SELECT key, value FROM setting"):
        if row["key"] in Settings.model_fields:
            stored[row["key"]] = json.loads(row["value"])
    try:
        return Settings(**stored)
    except ValidationError:
        return Settings()


def save_settings(conn: sqlite3.Connection, settings: Settings) -> None:
    conn.executemany(
        "INSERT INTO setting(key, value) VALUES (?, ?) "
        "ON CONFLICT(key) DO UPDATE SET value = excluded.value",
        [(key, json.dumps(value)) for key, value in settings.model_dump().items()],
    )


def local_tz(settings: Settings) -> tzinfo:
    if settings.timezone:
        return ZoneInfo(settings.timezone)
    return datetime.now().astimezone().tzinfo  # type: ignore[return-value]
