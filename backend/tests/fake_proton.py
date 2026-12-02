"""A fake Proton API for tests: real SRP maths and real OpenPGP keys.

It plays Proton's side independently of openCal's client code: it checks the
client's SRP proof, decrypts and verifies the cards openCal sends, and
serves events back the way Proton's API does. Nothing here talks to Proton.
"""

from __future__ import annotations

import base64
import json
import os
import secrets
from datetime import datetime, timezone

import httpx
import icalendar
import pysequoia

from opencal.proton.crypto import encrypt_card
from opencal.proton.srp import WIDTH, expand_hash, hash_password

BASE = "https://proton.test/api"
MAX_QUERY_SECONDS = 62 * 86400


def _lint(data: bytes) -> int:
    return int.from_bytes(data, "little")


def _lbytes(number: int) -> bytes:
    return number.to_bytes(WIDTH, "little")


def _armored_body(cert_or_tsk) -> str:
    return str(cert_or_tsk)


def _new_key():
    return pysequoia.Tsk.generate("openCal test <test@example.invalid>", profile=pysequoia.Profile.RFC4880)


def _armor_encrypt(data: bytes, cert) -> str:
    out = pysequoia.encrypt(data, recipients=[cert])
    return out.decode() if isinstance(out, bytes) else out


class FakeProton:
    def __init__(self, prime: int, username: str = "family@proton.me", password: str = "correct horse battery",
                 two_fa: bool = False, verification: bool = False, password_mode: int = 1) -> None:
        self.prime = prime
        self.modulus = _lbytes(prime)
        self.username = username
        self.password = password
        self.two_fa = two_fa
        # The human check: Proton answers 9001 on `verification_at` until the
        # request carries a token the person has solved on Proton's page.
        self.verification = verification
        self.verification_at = "core/v4/auth/info"
        self.hv_token = "hv-" + secrets.token_hex(8)
        self.solved_token: str | None = None
        self.password_mode = password_mode
        self.salt = base64.b64encode(os.urandom(10)).decode()
        x = _lint(hash_password(password, self.salt, self.modulus))
        self.verifier = pow(2, x, prime)

        self.user_key = _new_key()
        self.address_key = _new_key()
        self.calendar_key = _new_key()
        self.address_token = _armor_encrypt(b"address-passphrase", self.user_key.extract_certificate())
        self.calendar_passphrase = _armor_encrypt(b"calendar-passphrase", self.address_key.extract_certificate())

        self.uid: str | None = None
        self.access: str | None = None
        self.refresh_token: str | None = None
        self.awaiting_2fa = False
        self.refresh_revoked = False
        self.events: dict[str, dict] = {}
        self._next_id = 1
        self.requests: list[httpx.Request] = []
        self.fail_sync = False
        self._srp: dict = {}

    # ------------------------------------------------------------ helpers

    def client(self) -> httpx.AsyncClient:
        return httpx.AsyncClient(transport=httpx.MockTransport(self.handle))

    def expire_access(self) -> None:
        self.access = "expired-" + secrets.token_hex(4)

    def _ok(self, **body) -> httpx.Response:
        return httpx.Response(200, json={"Code": 1000, **body})

    def _error(self, status: int, code: int) -> httpx.Response:
        return httpx.Response(status, json={"Code": code, "Error": "nope"})

    def solve_captcha(self, new_token: bool = False) -> str:
        """What the person does on verify.proton.me. Returns the token that now works."""
        self.solved_token = "solved-" + secrets.token_hex(8) if new_token else self.hv_token
        return self.solved_token

    def _needs_human_check(self, request: httpx.Request, path: str) -> httpx.Response | None:
        if not self.verification or path != self.verification_at:
            return None
        token = request.headers.get("x-pm-human-verification-token")
        if token and token == self.solved_token and request.headers.get("x-pm-human-verification-token-type") == "captcha":
            return None
        return httpx.Response(422, json={
            "Code": 9001, "Error": "Human verification required",
            "Details": {"HumanVerificationToken": self.hv_token, "HumanVerificationMethods": ["captcha"]},
        })

    def _authed(self, request: httpx.Request) -> bool:
        return (
            self.access is not None
            and request.headers.get("x-pm-uid") == self.uid
            and request.headers.get("authorization") == f"Bearer {self.access}"
        )

    def add_event(self, title: str, start: str, end: str, rrule: str | None = None, uid: str | None = None,
                  recurrence_id: str | None = None, location: str | None = None) -> str:
        """Store an event the way Proton's own apps write one."""
        uid = uid or f"{secrets.token_hex(6)}@proton.me"
        signed = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Proton AG//WebCalendar//EN", "BEGIN:VEVENT",
                  f"UID:{uid}", "DTSTAMP:20261101T000000Z", f"DTSTART:{start}", f"DTEND:{end}"]
        if rrule:
            signed.append(f"RRULE:{rrule}")
        if recurrence_id:
            signed.append(f"RECURRENCE-ID:{recurrence_id}")
        signed += ["SEQUENCE:0", "END:VEVENT", "END:VCALENDAR", ""]
        encrypted = ["BEGIN:VCALENDAR", "VERSION:2.0", "BEGIN:VEVENT", f"UID:{uid}",
                     "DTSTAMP:20261101T000000Z", f"SUMMARY:{title}"]
        if location:
            encrypted.append(f"LOCATION:{location}")
        encrypted += ["END:VEVENT", "END:VCALENDAR", ""]
        key_packet, data = encrypt_card("\r\n".join(encrypted), self.calendar_key.extract_certificate())
        return self._store(uid, key_packet, [
            {"Type": 2, "Data": "\r\n".join(signed), "Signature": None},
            {"Type": 3, "Data": data, "Signature": None},
        ], [], recurrence_id)

    def _store(self, uid: str, key_packet: str, shared: list, calendar: list, recurrence_id: str | None) -> str:
        event_id = f"ev{self._next_id}"
        self._next_id += 1
        rec = None
        if recurrence_id:
            rec = int(datetime.strptime(recurrence_id.rstrip("Z"), "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc).timestamp()) \
                if "T" in recurrence_id else recurrence_id
        self.events[event_id] = {
            "ID": event_id, "UID": uid, "CalendarID": "cal1", "SharedKeyPacket": key_packet,
            "CalendarKeyPacket": None, "SharedEvents": shared, "CalendarEvents": calendar,
            "RecurrenceID": rec,
        }
        return event_id

    def decrypted(self, event_id: str) -> icalendar.Event:
        """Read an event back with Proton's keys, as a member of the calendar would."""
        event = self.events[event_id]
        merged = icalendar.Event()
        decryptor = self.calendar_key.decryptor()
        for card in event["SharedEvents"] + event["CalendarEvents"]:
            if card["Type"] in (1, 3):
                message = base64.b64decode(event["SharedKeyPacket"]) + base64.b64decode(card["Data"])
                text = pysequoia.decrypt(message, decryptor=decryptor).bytes.decode()
            else:
                text = card["Data"]
            for component in icalendar.Calendar.from_ical(text).walk("VEVENT"):
                for name, value in component.property_items(recursive=False):
                    if name not in ("BEGIN", "END") and name not in merged:
                        merged.add(name, value, encode=False)
        return merged

    def _verify(self, text: str, signature: str) -> bool:
        cert = self.address_key.extract_certificate()
        try:
            result = pysequoia.verify(text.encode(), store=lambda ids: [cert],
                                      signature=pysequoia.Sig.from_bytes(signature.encode()))
        except Exception:
            return False
        return bool(result.valid_sigs)

    # ------------------------------------------------------------ the API

    def handle(self, request: httpx.Request) -> httpx.Response:
        self.requests.append(request)
        path = request.url.path.removeprefix("/api/")
        body = json.loads(request.content) if request.content else {}
        method = request.method

        if (check := self._needs_human_check(request, path)) is not None:
            return check

        if (method, path) == ("POST", "core/v4/auth/info"):
            b = secrets.randbelow(self.prime - 2) + 2
            k = _lint(expand_hash(_lbytes(2) + self.modulus)) % self.prime
            server_ephemeral = (k * self.verifier + pow(2, b, self.prime)) % self.prime
            self._srp = {"b": b, "B": server_ephemeral, "user": body.get("Username")}
            modulus_msg = ("-----BEGIN PGP SIGNED MESSAGE-----\nHash: SHA256\n\n"
                           + base64.b64encode(self.modulus).decode()
                           + "\n-----BEGIN PGP SIGNATURE-----\n\nfake\n-----END PGP SIGNATURE-----\n")
            return self._ok(Modulus=modulus_msg, ServerEphemeral=base64.b64encode(_lbytes(server_ephemeral)).decode(),
                            Version=4, Salt=self.salt, SRPSession="srp-session-1")

        if (method, path) == ("POST", "core/v4/auth"):
            if body.get("Username") != self.username or body.get("SRPSession") != "srp-session-1":
                return self._error(422, 8002)
            a_bytes = base64.b64decode(body["ClientEphemeral"])
            b_bytes = _lbytes(self._srp["B"])
            u = _lint(expand_hash(a_bytes + b_bytes))
            shared = pow(_lint(a_bytes) * pow(self.verifier, u, self.prime) % self.prime, self._srp["b"], self.prime)
            s_bytes = _lbytes(shared)
            expected = expand_hash(a_bytes + b_bytes + s_bytes)
            if base64.b64decode(body["ClientProof"]) != expected:
                return self._error(422, 8002)
            self.uid, self.access, self.refresh_token = "uid-1", secrets.token_hex(8), secrets.token_hex(8)
            self.awaiting_2fa = self.two_fa
            return self._ok(
                UID=self.uid, AccessToken=self.access, RefreshToken=self.refresh_token,
                ServerProof=base64.b64encode(expand_hash(a_bytes + expected + s_bytes)).decode(),
                PasswordMode=self.password_mode, **{"2FA": {"Enabled": 1 if self.two_fa else 0}},
            )

        if (method, path) == ("POST", "auth/v4/refresh"):
            if self.refresh_revoked or body.get("RefreshToken") != self.refresh_token:
                return self._error(422, 10013)
            self.access, self.refresh_token = secrets.token_hex(8), secrets.token_hex(8)
            return self._ok(AccessToken=self.access, RefreshToken=self.refresh_token)

        if not self._authed(request):
            return self._error(401, 401)

        if (method, path) == ("POST", "core/v4/auth/2fa"):
            if body.get("TwoFactorCode") != "123456":
                return self._error(422, 8002)
            self.awaiting_2fa = False
            return self._ok()
        if (method, path) == ("DELETE", "core/v4/auth"):
            self.access = None
            return self._ok()
        if self.awaiting_2fa:
            return self._error(403, 9101)

        if (method, path) == ("GET", "core/v4/users"):
            return self._ok(User={"Keys": [{"ID": "uk1", "PrivateKey": str(self.user_key), "Primary": 1}]})
        if (method, path) == ("GET", "core/v4/keys/salts"):
            return self._ok(KeySalts=[{"ID": "uk1", "KeySalt": base64.b64encode(b"0123456789abcdef").decode()}])
        if (method, path) == ("GET", "core/v4/addresses"):
            return self._ok(Addresses=[{"ID": "addr1", "Email": self.username, "Keys": [
                {"ID": "ak1", "PrivateKey": str(self.address_key), "Token": self.address_token, "Primary": 1}]}])
        if (method, path) == ("GET", "calendar/v1"):
            return self._ok(Calendars=[{"ID": "cal1", "Members": [
                {"ID": "mem1", "AddressID": "addr1", "Name": "Family", "Color": "#2F6FEB"}]}])
        if (method, path) == ("GET", "calendar/v1/cal1/bootstrap"):
            return self._ok(
                Keys=[{"ID": "ck1", "PrivateKey": str(self.calendar_key), "Flags": 3}],
                Passphrase={"MemberPassphrases": [{"MemberID": "mem1", "Passphrase": self.calendar_passphrase}]},
                Members=[{"ID": "mem1", "AddressID": "addr1"}],
            )
        if (method, path) == ("GET", "calendar/v1/cal1/events"):
            params = request.url.params
            if "UID" in params:
                return self._ok(Events=[e for e in self.events.values() if e["UID"] == params["UID"]])
            # Assumed from Proton's web client, which only asks for one view
            # (at most about 6 weeks) at a time: longer ranges get code 2000.
            if int(params["End"]) - int(params["Start"]) > MAX_QUERY_SECONDS:
                return self._error(422, 2000)
            if params.get("Type") != "0":
                return self._ok(Events=[], More=0)
            return self._ok(Events=list(self.events.values()), More=0)
        if (method, path) == ("PUT", "calendar/v1/cal1/events/sync"):
            return self._sync(body)
        return self._error(404, 2501)

    def _sync(self, body: dict) -> httpx.Response:
        if self.fail_sync:
            return self._error(422, 2001)
        if body.get("MemberID") != "mem1":
            return self._error(422, 2001)
        responses = []
        for index, op in enumerate(body["Events"]):
            if "Event" not in op:
                self.events.pop(op["ID"], None)
                responses.append({"Index": index, "Response": {"Code": 1000}})
                continue
            event = op["Event"]
            shared = event["SharedEventContent"]
            signed_text = next(c["Data"] for c in shared if c["Type"] == 2)
            plain = self._decrypt_card(event["SharedKeyPacket"], next(c for c in shared if c["Type"] == 3)["Data"])
            ok = all(self._verify(c["Data"] if c["Type"] == 2 else plain, c["Signature"]) for c in shared)
            ok = ok and all(self._verify(c["Data"], c["Signature"]) for c in event["CalendarEventContent"])
            if not ok:
                responses.append({"Index": index, "Response": {"Code": 2001}})
                continue
            vevent = icalendar.Calendar.from_ical(signed_text).walk("VEVENT")[0]
            # Seen on real Proton (issue #21): a one-off change must be linked to its
            # series and reuse the series' session key. A plain create with a UID that
            # is already taken gets code 2001.
            if any(e["UID"] == str(vevent["UID"]) for e in self.events.values()):
                responses.append({"Index": index, "Response": {"Code": 2001}})
                continue
            rec = vevent.get("RECURRENCE-ID")
            rec_text = rec.to_ical().decode() if rec is not None else None
            event_id = self._store(str(vevent["UID"]), event["SharedKeyPacket"], shared,
                                   event["CalendarEventContent"], rec_text)
            responses.append({"Index": index, "Response": {"Code": 1000, "Event": {"ID": event_id}}})
        return httpx.Response(200, json={"Code": 1001, "Responses": responses})

    def _decrypt_card(self, key_packet: str, data: str) -> str:
        message = base64.b64decode(key_packet) + base64.b64decode(data)
        return pysequoia.decrypt(message, decryptor=self.calendar_key.decryptor()).bytes.decode()
