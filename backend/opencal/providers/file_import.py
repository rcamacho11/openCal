"""Read-only provider for imported .ics files (FR-7).

An exported calendar file is saved in the data dir and synced like any other
source. It is a snapshot: it changes only when a newer file is imported.
"""

from __future__ import annotations

import os
from pathlib import Path

import icalendar

from .base import CalendarProvider, ProviderError, Source

MAX_BYTES = 10 * 1024 * 1024  # same cap as share links
FILE_MODE = 0o600


class ImportError_(ProviderError):
    """The file can't be imported. The message is safe to show."""


def file_name(source_id: int) -> str:
    return f"{source_id}.ics"


def check_file(data: bytes) -> None:
    if len(data) > MAX_BYTES:
        raise ImportError_(f"The file is larger than {MAX_BYTES // (1024 * 1024)} MB")
    try:
        calendar = icalendar.Calendar.from_ical(data)
    except Exception:
        raise ImportError_("This doesn't look like a calendar file. Export it again as .ics.") from None
    if calendar.name != "VCALENDAR":
        raise ImportError_("This doesn't look like a calendar file. Export it again as .ics.")


class FileImportProvider(CalendarProvider):
    kind = "file"
    can_write = False

    def __init__(self, imports_dir: Path) -> None:
        self.imports_dir = imports_dir

    def _path(self, name: str) -> Path:
        # Names are always "<id>.ics", made by openCal, never taken from the upload.
        path = (self.imports_dir / name).resolve()
        if path.parent != self.imports_dir.resolve():
            raise ProviderError("The imported file is missing. Import it again.")
        return path

    def save(self, source_id: int, data: bytes) -> str:
        check_file(data)
        self.imports_dir.mkdir(parents=True, exist_ok=True)
        name = file_name(source_id)
        path = self._path(name)
        temp = path.with_suffix(".tmp")
        fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, FILE_MODE)
        with os.fdopen(fd, "wb") as f:
            f.write(data)
        os.chmod(temp, FILE_MODE)
        os.replace(temp, path)
        return name

    def remove(self, name: str) -> None:
        try:
            self._path(name).unlink(missing_ok=True)
        except ProviderError:
            pass

    async def fetch(self, source: Source) -> bytes:
        try:
            return self._path(source.remote_ref).read_bytes()
        except OSError:
            raise ProviderError("The imported file is missing. Import it again.") from None
