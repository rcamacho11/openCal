"""Process-level configuration, read from environment variables.

User-facing settings (theme, location, calendars) live in SQLite instead,
so they can be changed from the UI.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Config:
    db_path: Path
    host: str
    port: int
    static_dir: Path


def load_config() -> Config:
    data_dir = Path(os.environ.get("OPENCAL_DATA_DIR", Path.home() / ".local/share/opencal"))
    return Config(
        db_path=Path(os.environ.get("OPENCAL_DB", data_dir / "opencal.db")),
        # Localhost only by default: the kiosk browser runs on the same device.
        host=os.environ.get("OPENCAL_HOST", "127.0.0.1"),
        port=int(os.environ.get("OPENCAL_PORT", "8000")),
        static_dir=Path(os.environ.get("OPENCAL_STATIC_DIR", Path(__file__).parent / "static")),
    )
