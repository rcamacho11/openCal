"""Wi-Fi through NetworkManager's nmcli, the clock and the time zone. See docs/backend.md.

The Wi-Fi password only ever goes to nmcli's stdin: never into its arguments,
where any user could read it from the process list, and never into a log line,
an error or a response. nmcli's own error text is never passed on either, since
it can quote what was sent.
"""

from __future__ import annotations

import asyncio
import os
import shutil
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from zoneinfo import ZoneInfo

TIMEOUT_S = 45
# nmcli waits this long for the network to join before it gives up, inside TIMEOUT_S.
WAIT_S = 40
# After the radio is switched on, the chip takes a few seconds to find networks.
RADIO_TRIES = 5
RADIO_WAIT_S = 2


@dataclass(frozen=True)
class CommandResult:
    code: int
    out: str
    err: str


Runner = Callable[[list[str], str | None], Awaitable[CommandResult]]


async def run_command(args: list[str], stdin: str | None = None) -> CommandResult:
    """Runs a command without a shell, in the C locale so its output reads the same everywhere."""
    proc = await asyncio.create_subprocess_exec(
        *args,
        stdin=asyncio.subprocess.PIPE if stdin is not None else asyncio.subprocess.DEVNULL,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.PIPE,
        env={**os.environ, "LC_ALL": "C"},
    )
    try:
        out, err = await asyncio.wait_for(
            proc.communicate(stdin.encode() if stdin is not None else None), TIMEOUT_S
        )
    except TimeoutError:
        proc.kill()
        await proc.wait()
        return CommandResult(124, "", "")
    return CommandResult(proc.returncode or 0, out.decode(errors="replace"), err.decode(errors="replace"))


class NetworkError(Exception):
    """A Wi-Fi change that didn't work. The message is safe to show."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


NOT_HERE = NetworkError(503, "Wi-Fi can only be set up on the openCal device")
BUSY = NetworkError(409, "openCal is already changing the Wi-Fi. Wait a moment and try again.")
WRONG_PASSWORD = NetworkError(401, "That password didn't work. Check it and try again.")
NOT_FOUND = NetworkError(404, "That network isn't in range anymore. Look again and pick it from the list.")
FAILED = NetworkError(502, "openCal couldn't join that network. Try again, or pick another one.")
NOT_ON_WIFI = NetworkError(404, "openCal isn't on a Wi-Fi network")
DASH = NetworkError(422, "openCal can't join a network whose name starts with -")
RADIO_OFF = NetworkError(503, "Wi-Fi is switched off on openCal and couldn't be turned on. "
                              "Restart openCal and look again, or plug in a network cable.")


def split_terse(line: str) -> list[str]:
    """One line of `nmcli -t` output. `:` inside a value is written `\\:`, and `\\` as `\\\\`."""
    fields, current, escaped = [], [], False
    for char in line:
        if escaped:
            current.append(char)
            escaped = False
        elif char == "\\":
            escaped = True
        elif char == ":":
            fields.append("".join(current))
            current = []
        else:
            current.append(char)
    fields.append("".join(current))
    return fields


def bars(signal: int) -> int:
    """nmcli's 0 to 100 signal as 1 to 4 bars."""
    if signal >= 75:
        return 4
    if signal >= 50:
        return 3
    if signal >= 25:
        return 2
    return 1


def _wrong_password(result: CommandResult) -> bool:
    err = result.err.lower()
    return result.code == 4 and any(word in err for word in ("secret", "password", "psk", "802-1x"))


class NetworkService:
    def __init__(self, nmcli: str | None, timedatectl: str | None = None, run: Runner = run_command) -> None:
        self.nmcli = nmcli
        self.timedatectl = timedatectl
        self.run = run
        self.sleep: Callable[[float], Awaitable[None]] = asyncio.sleep
        self.lock = asyncio.Lock()

    @classmethod
    def from_env(cls) -> NetworkService:
        return cls(os.environ.get("OPENCAL_NMCLI") or shutil.which("nmcli"), shutil.which("timedatectl"))

    async def _nmcli(self, *args: str, stdin: str | None = None) -> CommandResult:
        return await self.run([self.nmcli, *args], stdin)

    async def _devices(self) -> list[list[str]]:
        result = await self._nmcli("-t", "-f", "TYPE,STATE,CONNECTION", "device", "status")
        if result.code != 0:
            return []
        return [split_terse(line) for line in result.out.splitlines() if line]

    async def _active_ssid(self) -> str | None:
        result = await self._nmcli("-t", "-f", "ACTIVE,SSID", "device", "wifi", "list", "--rescan", "no")
        for line in result.out.splitlines():
            fields = split_terse(line)
            if len(fields) >= 2 and fields[0] == "yes" and fields[1]:
                return fields[1]
        return None

    async def _clock_synced(self) -> bool:
        if not self.timedatectl:
            return True  # not a systemd machine, so its clock is set some other way
        result = await self.run([self.timedatectl, "show", "-p", "NTPSynchronized", "--value"], None)
        return result.out.strip() == "yes"

    async def set_timezone(self, name: str) -> bool:
        """Sets the Pi's own time zone. False when it can't, and openCal's setting still applies.

        The polkit rule in deploy/pi/51-opencal-timezone.rules allows this and nothing else.
        """
        if not self.timedatectl or not name or name.startswith("-"):
            return False
        try:
            ZoneInfo(name)
        except Exception:
            return False
        result = await self.run([self.timedatectl, "set-timezone", name], None)
        return result.code == 0

    async def status(self) -> dict:
        """{wifi, connected, network, internet, clock_synced} for GET /api/network."""
        clock = await self._clock_synced()
        if not self.nmcli:
            return {"wifi": False, "connected": None, "network": None, "internet": None, "clock_synced": clock}
        devices = await self._devices()
        has_wifi = any(d[0] == "wifi" for d in devices)
        up = {d[0]: d[2] if len(d) > 2 else "" for d in devices if len(d) > 1 and d[1] == "connected"}
        connected, network = None, None
        if "ethernet" in up:
            connected = "ethernet"
        elif "wifi" in up:
            connected = "wifi"
            network = await self._active_ssid() or up["wifi"] or None
        check = await self._nmcli("-t", "networking", "connectivity", "check")
        return {
            "wifi": has_wifi,
            "connected": connected,
            "network": network,
            "internet": check.code == 0 and check.out.strip() == "full",
            "clock_synced": clock,
        }

    async def _radio_on(self) -> bool:
        """Switches NetworkManager's Wi-Fi on if it is off. True if it was off.

        Raspberry Pi OS keeps it off until a Wi-Fi country is set, and then every scan is
        empty. The polkit rule in deploy/pi/50-opencal-network.rules allows this.
        """
        state = await self._nmcli("-t", "radio", "wifi")
        if state.code != 0 or state.out.strip() != "disabled":
            return False
        if (await self._nmcli("radio", "wifi", "on")).code != 0:
            raise RADIO_OFF
        return True

    async def _scan_lines(self) -> list[str]:
        """A fresh scan, or NetworkManager's last one when it won't scan again just now."""
        fields = ("-t", "-f", "IN-USE,SSID,SIGNAL,SECURITY", "device", "wifi", "list")
        result = await self._nmcli(*fields, "--rescan", "yes")
        if result.code != 0:
            result = await self._nmcli(*fields, "--rescan", "no")
        if result.code != 0:
            raise FAILED
        return [line for line in result.out.splitlines() if line]

    async def scan(self) -> list[dict]:
        """Networks nearby, one row per name with its strongest signal, the one in use first."""
        if not self.nmcli:
            raise NOT_HERE
        turned_on = await self._radio_on()
        lines = await self._scan_lines()
        # A radio just switched on finds nothing at first: give it a few seconds.
        for _ in range(RADIO_TRIES if turned_on else 0):
            if lines:
                break
            await self.sleep(RADIO_WAIT_S)
            lines = await self._scan_lines()
        best: dict[str, dict] = {}
        for line in lines:
            fields = split_terse(line)
            if len(fields) < 4 or not fields[1]:
                continue  # a network that hides its name
            in_use, ssid, signal, security = fields[:4]
            try:
                strength = int(signal)
            except ValueError:
                strength = 0
            row = {"ssid": ssid, "signal": strength, "secure": security not in ("", "--"),
                   "connected": in_use.strip() == "*"}
            old = best.get(ssid)
            if old is None:
                best[ssid] = row
            else:
                best[ssid] = {**(row if strength > old["signal"] else old),
                              "connected": old["connected"] or row["connected"]}
        rows = sorted(best.values(), key=lambda r: (not r["connected"], -r["signal"], r["ssid"].lower()))
        return [{"ssid": r["ssid"], "bars": bars(r["signal"]), "secure": r["secure"], "connected": r["connected"]}
                for r in rows]

    async def connect(self, ssid: str, password: str | None, hidden: bool = False) -> dict:
        if not self.nmcli:
            raise NOT_HERE
        if ssid.startswith("-"):
            raise DASH  # nmcli would read it as an option
        if self.lock.locked():
            raise BUSY
        async with self.lock:
            args = ["--wait", str(WAIT_S), "--ask", "device", "wifi", "connect", ssid]
            if hidden:
                args += ["hidden", "yes"]
            # --ask reads the password from stdin when the network wants one.
            result = await self._nmcli(*args, stdin=(password or "") + "\n")
            if result.code != 0:
                if result.code == 10:
                    raise NOT_FOUND
                # The half made profile would keep trying the wrong password.
                await self._nmcli("connection", "delete", "id", ssid)
                if password and _wrong_password(result):
                    raise WRONG_PASSWORD
                raise FAILED
        return await self.status()

    async def forget(self) -> None:
        if not self.nmcli:
            raise NOT_HERE
        if self.lock.locked():
            raise BUSY
        async with self.lock:
            name = next((d[2] for d in await self._devices()
                         if len(d) > 2 and d[0] == "wifi" and d[1] == "connected" and d[2]), None)
            if name is None:
                raise NOT_ON_WIFI
            result = await self._nmcli("connection", "delete", "id", name)
            if result.code != 0:
                raise FAILED
