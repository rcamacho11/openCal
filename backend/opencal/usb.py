"""Calendar files on USB sticks. See docs/backend.md.

On the Pi, a udev rule from deploy/pi/ mounts each stick read-only under
/media/opencal/<name>. The screen only ever sends a file's id, a hash made
here, so no path from the browser is ever opened, and nothing here writes to
the stick.
"""

from __future__ import annotations

import hashlib
import os
from datetime import date, datetime, timezone
from pathlib import Path

import icalendar

from .providers.file_import import MAX_BYTES, ImportError_, check_file

MAX_DEPTH = 3
MAX_FILES = 50


class UsbError(Exception):
    """A file that can't be used. The message is safe to show."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


GONE = UsbError(404, "That file isn't on the USB stick anymore. Plug it in again.")
TOO_BIG = UsbError(413, f"Files can be up to {MAX_BYTES // (1024 * 1024)} MB.")
CANT_READ = UsbError(422, "openCal can't read this file. Export the calendar again, or choose another file.")


def _first_day(value) -> date | None:
    if isinstance(value, datetime):
        return value.date()
    if isinstance(value, date):
        return value
    return None


class UsbFiles:
    def __init__(self, root: Path) -> None:
        self.root = root

    def _id(self, path: Path) -> str:
        return hashlib.sha256(str(path.relative_to(self.root)).encode()).hexdigest()[:16]

    def plugged_in(self) -> bool:
        try:
            return any(entry.is_dir(follow_symlinks=False) and not entry.name.startswith(".")
                       for entry in os.scandir(self.root))
        except OSError:
            return False

    def _paths(self) -> list[Path]:
        found: list[Path] = []
        if not self.root.is_dir():
            return found
        for folder, dirs, files in os.walk(self.root, followlinks=False):
            depth = len(Path(folder).relative_to(self.root).parts)
            # Stick folders are at depth 1, so their files count from there.
            dirs[:] = [] if depth > MAX_DEPTH else sorted(d for d in dirs if not d.startswith("."))
            for name in sorted(files):
                path = Path(folder) / name
                if name.startswith(".") or not name.lower().endswith(".ics") or path.is_symlink():
                    continue
                if path.is_file():
                    found.append(path)
        return found

    def list(self) -> dict:
        rows = []
        for path in self._paths():
            try:
                info = path.stat()
            except OSError:
                continue
            rows.append({
                "id": self._id(path),
                "name": path.name,
                "size": info.st_size,
                "modified": datetime.fromtimestamp(info.st_mtime, timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                "too_big": info.st_size > MAX_BYTES,
            })
        rows.sort(key=lambda r: r["modified"], reverse=True)
        return {"plugged_in": self.plugged_in(), "files": rows[:MAX_FILES]}

    def _find(self, file_id: str) -> Path:
        path = next((p for p in self._paths() if self._id(p) == file_id), None)
        if path is None:
            raise GONE
        return path

    def name(self, file_id: str) -> str:
        return self._find(file_id).name

    def read(self, file_id: str) -> bytes:
        path = self._find(file_id)
        try:
            if path.stat().st_size > MAX_BYTES:
                raise TOO_BIG
            with path.open("rb") as f:
                data = f.read(MAX_BYTES + 1)
        except OSError:
            raise GONE from None
        if len(data) > MAX_BYTES:
            raise TOO_BIG
        return data

    def preview(self, file_id: str) -> dict:
        """{name, events, first, last}: how many events, and the days of the first and last."""
        path = self._find(file_id)
        data = self.read(file_id)
        try:
            check_file(data)
            calendar = icalendar.Calendar.from_ical(data)
        except (ImportError_, ValueError):
            raise CANT_READ from None
        days = []
        count = 0
        for event in calendar.walk("VEVENT"):
            count += 1
            start = event.get("DTSTART")
            day = _first_day(start.dt) if start is not None else None
            if day:
                days.append(day)
        return {
            "name": path.name,
            "events": count,
            "first": min(days).isoformat() if days else None,
            "last": max(days).isoformat() if days else None,
        }
