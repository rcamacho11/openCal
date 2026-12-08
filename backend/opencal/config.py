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
    key_path: Path
    host: str
    port: int
    static_dir: Path
    # Where the udev rule in deploy/pi/ mounts USB sticks, read-only.
    usb_dir: Path = Path("/media/opencal")
    # openCal's public app id at Microsoft, for Outlook sign-in. No client secret.
    microsoft_client_id: str | None = None
    # Set only when the SD card installer runs this backend as its sign-in helper (setup mode).
    # Then GET /api/setup/export answers to this token, and nothing else ever does.
    setup_token: str | None = None

    @property
    def imports_dir(self) -> Path:
        """Imported .ics files, next to the key file in the data dir."""
        return self.key_path.parent / "imports"

    @property
    def setup_path(self) -> Path:
        """Where opencal.firstboot leaves the installer's setup file for the server to import."""
        return self.key_path.parent / "setup.json"


def load_config() -> Config:
    data_dir = Path(os.environ.get("OPENCAL_DATA_DIR", Path.home() / ".local/share/opencal"))
    return Config(
        db_path=Path(os.environ.get("OPENCAL_DB", data_dir / "opencal.db")),
        # Kept apart from the database file so a copied database alone reveals no secrets.
        key_path=data_dir / "secret.key",
        # Localhost only by default: the kiosk browser runs on the same device.
        host=os.environ.get("OPENCAL_HOST", "127.0.0.1"),
        port=int(os.environ.get("OPENCAL_PORT", "8000")),
        static_dir=Path(os.environ.get("OPENCAL_STATIC_DIR", Path(__file__).parent / "static")),
        usb_dir=Path(os.environ.get("OPENCAL_USB_DIR", "/media/opencal")),
        microsoft_client_id=os.environ.get("OPENCAL_MICROSOFT_CLIENT_ID") or None,
        setup_token=os.environ.get("OPENCAL_SETUP_TOKEN") or None,
    )
