"""Fill a dev database with a demo household: `make seed` or `python -m opencal.seed`.

Each demo person gets their own imported .ics calendar, saved and synced the
same way as a file someone uploads. Seeding wipes the dev database and
imported files first, so running it again starts clean. It refuses to run
against the real data dir. Nothing seeded is a real link, token or password.
"""

from __future__ import annotations

import asyncio
import os
import shutil
import sys
from datetime import date, datetime, timezone
from pathlib import Path

import httpx

from . import db, repo
from .config import Config, load_config
from .demo import DEMO_PEOPLE, demo_ics
from .ics import utc_iso
from .providers.file_import import FileImportProvider
from .providers.registry import Providers
from .secrets import SecretBox
from .sync import Syncer

HOUSEHOLD = "Demo household"
DEV_DATA_DIR = ".data"


class SeedRefused(Exception):
    """Seeding would touch real data. The message is safe to show."""


def real_data_dir() -> Path:
    """The data dir openCal uses when OPENCAL_DATA_DIR is not set."""
    return Path.home() / ".local/share/opencal"


def _inside(path: Path, folder: Path) -> bool:
    return path.resolve().is_relative_to(folder.resolve())


def check_dev(config: Config) -> None:
    real = real_data_dir()
    for path in (config.db_path, config.key_path):
        if _inside(path, real):
            raise SeedRefused(
                f"Refusing to seed {real}, the real data dir. "
                f"Set OPENCAL_DATA_DIR to a dev folder such as {DEV_DATA_DIR}/."
            )


def reset(config: Config) -> None:
    """Remove the dev database and imported files. The key file stays."""
    for suffix in ("", "-wal", "-shm"):
        Path(f"{config.db_path}{suffix}").unlink(missing_ok=True)
    shutil.rmtree(config.imports_dir, ignore_errors=True)


async def _sync(config: Config, secret_box: SecretBox) -> None:
    async with httpx.AsyncClient() as client:
        providers = Providers(client, secret_box, config.imports_dir)
        await Syncer(config.db_path, providers).sync_all()


def seed(config: Config, today: date | None = None) -> dict:
    """Reset the dev data and fill it. Returns counts for the summary line."""
    check_dev(config)
    reset(config)
    db.init_db(config.db_path)
    secret_box = SecretBox.from_file(config.key_path)
    files = FileImportProvider(config.imports_dir)
    now = utc_iso(datetime.now(timezone.utc))

    with db.connect(config.db_path) as conn:
        conn.execute("INSERT INTO household (name) VALUES (?)", (HOUSEHOLD,))
        account_id = repo.ics_account(conn, "file")
        for name, color in DEMO_PEOPLE:
            person = repo.add_person(conn, name, color, None)
            source_id = repo.insert_source(conn, account_id, person["id"], f"{name}'s calendar",
                                           secret_box.encrypt("pending"))
            file_name = files.save(source_id, demo_ics(today, person=name))
            repo.update_source(conn, source_id, {"remote_ref": secret_box.encrypt(file_name),
                                                 "imported_at": now})

    asyncio.run(_sync(config, secret_box))

    with db.connect(config.db_path) as conn:
        return {
            "people": conn.execute("SELECT COUNT(*) FROM person").fetchone()[0],
            "sources": conn.execute("SELECT COUNT(*) FROM calendar_source").fetchone()[0],
            "events": conn.execute("SELECT COUNT(*) FROM event").fetchone()[0],
            "failed": conn.execute(
                "SELECT COUNT(*) FROM calendar_source WHERE last_error IS NOT NULL").fetchone()[0],
        }


def main() -> int:
    os.environ.setdefault("OPENCAL_DATA_DIR", str(Path.cwd() / DEV_DATA_DIR))
    config = load_config()
    try:
        counts = seed(config)
    except SeedRefused as exc:
        print(exc, file=sys.stderr)
        return 1
    print(f"Seeded {config.db_path}: {counts['people']} people, {counts['sources']} calendars, "
          f"{counts['events']} events.")
    if counts["failed"]:
        print(f"{counts['failed']} calendars failed to sync.", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
