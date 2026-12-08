"""First boot of an SD card made by the installer: `python -m opencal.firstboot`, as root.

`opencal-setup.service` runs this once, before NetworkManager and the openCal server, when the
boot partition has `opencal-setup.json` (page 18 of the diagrams):

1. Wi-Fi goes into a NetworkManager keyfile, mode 0600 and owned by root, the same place
   NetworkManager keeps a network joined on the wall. The password is never on a command line.
2. People and calendars move into the data dir as `setup.json`, mode 0600, owned by the service
   user, for the server to import with this wall's key (`setup_file.import_pending`).
3. The file on the boot partition is overwritten and deleted.

A file that can't be read is wiped all the same, so its secrets never stay on the card.
Nothing here prints or logs a value from the file.
"""

from __future__ import annotations

import os
import pwd
import sys
import uuid
from pathlib import Path

from . import setup_file

BOOT_FILE = Path(os.environ.get("OPENCAL_BOOT_SETUP", "/boot/firmware/opencal-setup.json"))
DATA_DIR = Path(os.environ.get("OPENCAL_DATA_DIR", "/var/lib/opencal"))
NM_DIR = Path(os.environ.get("OPENCAL_NM_DIR", "/etc/NetworkManager/system-connections"))
SERVICE_USER = os.environ.get("OPENCAL_SERVICE_USER", "opencal")
WIFI_FILE = "opencal-wifi.nmconnection"


def _escape(value: str) -> str:
    """A value for a GLib keyfile, which NetworkManager reads: backslash escapes, no line breaks."""
    out = value.replace("\\", "\\\\").replace("\n", "\\n").replace("\r", "\\r").replace("\t", "\\t")
    if out.startswith(" "):
        out = "\\s" + out[1:]
    return out


def wifi_keyfile(wifi: dict) -> str:
    """A NetworkManager keyfile for the network. The name is written as bytes, so any name works."""
    ssid = ";".join(str(b) for b in wifi["ssid"].encode()) + ";"
    lines = [
        "[connection]",
        "id=openCal Wi-Fi",
        f"uuid={uuid.uuid4()}",
        "type=wifi",
        "autoconnect=true",
        "",
        "[wifi]",
        "mode=infrastructure",
        f"ssid={ssid}",
    ]
    if wifi.get("hidden"):
        lines.append("hidden=true")
    if wifi.get("password"):
        lines += ["", "[wifi-security]", "key-mgmt=wpa-psk", f"psk={_escape(wifi['password'])}"]
    lines += ["", "[ipv4]", "method=auto", "", "[ipv6]", "method=auto", ""]
    return "\n".join(lines)


def _owner() -> tuple[int, int] | None:
    try:
        user = pwd.getpwnam(SERVICE_USER)
    except KeyError:
        return None
    return user.pw_uid, user.pw_gid


def run(boot_file: Path = BOOT_FILE, data_dir: Path = DATA_DIR, nm_dir: Path = NM_DIR,
        owner: tuple[int, int] | None = None) -> str:
    """Apply and wipe the boot partition's setup file. Returns a short word for the journal."""
    if not boot_file.exists():
        return "none"
    try:
        data = setup_file.load(boot_file)
    except setup_file.SetupError as error:
        setup_file.wipe(boot_file)
        return f"not used: {error}"
    try:
        if data["wifi"]:
            setup_file.write_private(nm_dir / WIFI_FILE, wifi_keyfile(data["wifi"]).encode())
        if data["people"] or data["accounts"]:
            if not data_dir.exists():
                data_dir.mkdir(mode=0o700, parents=True)
                if owner:
                    os.chown(data_dir, *owner)
            rest = dict(data, wifi=None)
            setup_file.write_private(data_dir / "setup.json", setup_file.dumps(rest), owner)
    finally:
        setup_file.wipe(boot_file)
    return "applied"


def main() -> int:
    result = run(owner=_owner())
    print(f"openCal setup file: {result}", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
