"""The setup file the installer writes to an SD card (issue #79, page 18 of the diagrams).

The installer signs in on a computer with this same backend, running as a helper in setup mode.
`export_setup` reads what it signed in to, with the secrets decrypted, so the installer can put
it on the card. On the Pi, `opencal.firstboot` (as root) moves the file off the boot partition
and sets up Wi-Fi, then `import_pending` (as the service, at start) adds the people and
calendars with every secret encrypted by this wall's own key, and wipes the file.

The file holds secrets in plain text until the first boot, so nothing here ever logs, returns
or quotes a value from it. Errors name what is wrong, never what was in it.
"""

from __future__ import annotations

import json
import logging
import os
import sqlite3
from pathlib import Path
from typing import Any

from . import repo
from .secrets import SecretBox, SecretError

log = logging.getLogger(__name__)

FORMAT = 1
# The boot partition is FAT and small, and a real file is a few kilobytes.
MAX_BYTES = 256 * 1024
MAX_PEOPLE = 20
MAX_ACCOUNTS = 20
MAX_SOURCES = 50
# The accounts the installer can sign in to or add, as (provider, auth_type).
ACCOUNT_KINDS = {("proton", "password"), ("icloud", "token"), ("microsoft", "oauth"), ("ics", "share_link")}


class SetupError(Exception):
    """The setup file is missing parts or has a value of the wrong kind. Never quotes a value."""


# ---------------------------------------------------------------- reading and checking

def _text(value: Any, what: str, limit: int = 200, empty: bool = False) -> str:
    if not isinstance(value, str) or (not empty and not value.strip()) or len(value) > limit:
        raise SetupError(f"The setup file has a bad {what}.")
    return value


def _flag(value: Any, what: str) -> bool:
    if not isinstance(value, bool):
        raise SetupError(f"The setup file has a bad {what}.")
    return value


def check_wifi(wifi: Any) -> dict | None:
    """`{ssid, password, hidden}` or None. WPA passwords are 8 to 63 characters; open networks have none."""
    if wifi is None:
        return None
    if not isinstance(wifi, dict):
        raise SetupError("The setup file has a bad Wi-Fi section.")
    ssid = _text(wifi.get("ssid"), "Wi-Fi name", 64)
    if len(ssid.encode()) > 32:
        raise SetupError("The setup file has a bad Wi-Fi name.")
    password = wifi.get("password")
    if password is not None:
        password = _text(password, "Wi-Fi password", 64)
        if not 8 <= len(password) <= 63:
            raise SetupError("The setup file has a bad Wi-Fi password.")
    return {"ssid": ssid, "password": password, "hidden": _flag(wifi.get("hidden", False), "Wi-Fi setting")}


def check(data: Any) -> dict:
    """Check a parsed setup file and return it in a known shape. Raises SetupError."""
    if not isinstance(data, dict) or data.get("format") != FORMAT:
        raise SetupError("The setup file is not one this version of openCal can read.")
    people = data.get("people", [])
    accounts = data.get("accounts", [])
    if not isinstance(people, list) or len(people) > MAX_PEOPLE:
        raise SetupError("The setup file has a bad list of people.")
    if not isinstance(accounts, list) or len(accounts) > MAX_ACCOUNTS:
        raise SetupError("The setup file has a bad list of calendars.")

    keys = set()
    clean_people = []
    for p in people:
        if not isinstance(p, dict):
            raise SetupError("The setup file has a bad person.")
        key = _text(p.get("key"), "person", 40)
        color = p.get("color")
        if key in keys or color not in repo.PERSON_COLORS:
            raise SetupError("The setup file has a bad person.")
        keys.add(key)
        clean_people.append({"key": key, "name": _text(p.get("name"), "person name", 60), "color": color})

    clean_accounts = []
    sources_total = 0
    for a in accounts:
        if not isinstance(a, dict) or (a.get("provider"), a.get("auth_type")) not in ACCOUNT_KINDS:
            raise SetupError("The setup file has a bad calendar account.")
        share_links = a["auth_type"] == "share_link"
        secret = a.get("secret")
        if share_links:
            if secret is not None:
                raise SetupError("The setup file has a bad calendar account.")
        else:
            secret = _text(secret, "calendar sign-in", 64 * 1024)
        sources = a.get("sources", [])
        if not isinstance(sources, list) or not sources:
            raise SetupError("The setup file has a calendar account with no calendars.")
        sources_total += len(sources)
        if sources_total > MAX_SOURCES:
            raise SetupError("The setup file has too many calendars.")
        clean_sources = []
        for s in sources:
            if not isinstance(s, dict):
                raise SetupError("The setup file has a bad calendar.")
            person = s.get("person")
            if person is not None and person not in keys:
                raise SetupError("The setup file has a calendar for someone who isn't in it.")
            clean_sources.append({
                "name": _text(s.get("name"), "calendar name", 200),
                "remote_ref": _text(s.get("remote_ref"), "calendar", 4096),
                "person": person,
                "enabled": _flag(s.get("enabled", True), "calendar setting"),
                "writable": _flag(s.get("writable", False), "calendar setting"),
            })
        clean_accounts.append({
            "provider": a["provider"],
            "auth_type": a["auth_type"],
            "label": _text(a.get("label"), "account name", 200),
            "secret": secret,
            "sources": clean_sources,
        })
    return {"format": FORMAT, "wifi": check_wifi(data.get("wifi")), "people": clean_people, "accounts": clean_accounts}


def load(path: Path) -> dict:
    """Read and check a setup file. Raises SetupError, never with the file's text in it."""
    try:
        raw = path.read_bytes()
    except OSError:
        raise SetupError("The setup file could not be read.") from None
    if len(raw) > MAX_BYTES:
        raise SetupError("The setup file is too big.")
    try:
        data = json.loads(raw)
    except (ValueError, UnicodeDecodeError):
        # `from None`: a JSON error quotes the text around the mistake.
        raise SetupError("The setup file is not valid JSON.") from None
    return check(data)


def dumps(data: dict) -> bytes:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":")).encode()


def wipe(path: Path) -> None:
    """Overwrite a file with zeros, flush it, then delete it. Missing is fine."""
    try:
        size = path.stat().st_size
    except FileNotFoundError:
        return
    try:
        with open(path, "r+b") as f:
            f.write(b"\0" * size)
            f.flush()
            os.fsync(f.fileno())
    except OSError:
        pass
    path.unlink(missing_ok=True)


def write_private(path: Path, data: bytes, owner: tuple[int, int] | None = None) -> None:
    """Write a file only its owner can read: mode 0600 from the moment it exists."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + ".tmp")
    tmp.unlink(missing_ok=True)
    fd = os.open(tmp, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
        f.flush()
        os.fsync(f.fileno())
    if owner is not None:
        os.chown(tmp, *owner)
    os.replace(tmp, path)


# ---------------------------------------------------------------- export, on the computer

def export_setup(conn: sqlite3.Connection, box: SecretBox) -> dict:
    """Everything the helper signed in to, secrets decrypted, in the setup file's shape.

    Only for setup mode: the API answers this only with the installer's one-time token.
    """
    people = [{"key": f"p{p['id']}", "name": p["name"], "color": p["color"]} for p in repo.list_people(conn)]
    accounts = []
    for a in conn.execute("SELECT * FROM account ORDER BY id"):
        if (a["provider"], a["auth_type"]) not in ACCOUNT_KINDS:
            continue
        rows = conn.execute("SELECT * FROM calendar_source WHERE account_id = ? ORDER BY id", (a["id"],)).fetchall()
        if not rows:
            continue
        accounts.append({
            "provider": a["provider"],
            "auth_type": a["auth_type"],
            "label": a["label"],
            "secret": box.decrypt(a["secret"]) if a["secret"] else None,
            "sources": [{
                "name": s["name"],
                "remote_ref": box.decrypt(s["remote_ref"]),
                "person": f"p{s['person_id']}" if s["person_id"] is not None else None,
                "enabled": bool(s["enabled"]),
                "writable": bool(s["writable"]),
            } for s in rows],
        })
    return {"format": FORMAT, "wifi": None, "people": people, "accounts": accounts}


# ---------------------------------------------------------------- import, on the wall

def import_setup(conn: sqlite3.Connection, box: SecretBox, data: dict) -> dict:
    """Add the people and calendars from a checked setup file, secrets encrypted. One transaction.

    A person whose name is already on the wall is reused, so a second run adds nothing new.
    """
    existing = {p["name"]: p["id"] for p in repo.list_people(conn)}
    ids: dict[str, int] = {}
    people_added = 0
    for p in data["people"]:
        if p["name"] in existing:
            ids[p["key"]] = existing[p["name"]]
            continue
        ids[p["key"]] = repo.add_person(conn, p["name"], p["color"], None)["id"]
        existing[p["name"]] = ids[p["key"]]
        people_added += 1
    calendars = 0
    for a in data["accounts"]:
        if a["auth_type"] == "share_link":
            account_id = repo.ics_account(conn, "share_link")
        else:
            account_id = repo.save_signed_in_account(conn, a["provider"], a["auth_type"], a["label"], box.encrypt(a["secret"]))
        for s in a["sources"]:
            source_id = repo.insert_source(conn, account_id, ids.get(s["person"]) if s["person"] else None,
                                           s["name"], box.encrypt(s["remote_ref"]))
            repo.update_source(conn, source_id, {"enabled": s["enabled"], "writable": s["writable"]})
            calendars += 1
    return {"people": people_added, "calendars": calendars}


def import_pending(db_path: Path, box: SecretBox, path: Path) -> dict | None:
    """Import the setup file `opencal.firstboot` left in the data dir, then wipe it.

    Returns what was added, or None when there was no file. A bad file is wiped too, so its
    secrets never stay on the card; the wall then starts empty and shows first run.
    """
    if not path.exists():
        return None
    try:
        data = load(path)
        from . import db
        with db.connect(db_path) as conn:
            added = import_setup(conn, box, data)
        log.info("Setup file imported: %d people, %d calendars", added["people"], added["calendars"])
        return added
    except (SetupError, SecretError, sqlite3.Error) as error:
        # The message is one of ours and quotes no value; the exception type is enough for sqlite.
        log.warning("Setup file not imported: %s", error if isinstance(error, SetupError) else type(error).__name__)
        return {"people": 0, "calendars": 0, "error": True}
    finally:
        wipe(path)
