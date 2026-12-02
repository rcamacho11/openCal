"""Proton sign-in: SRP, 2FA, then unlocking the user's keys.

The password is used for the SRP proof and to derive the key passphrases,
and is then dropped. A sign-in waiting for its 2FA code, or for a person to
solve Proton's human check, holds the password in memory for at most five
minutes. See diagrams/opencal.drawio, page 7.
"""

from __future__ import annotations

import base64
import secrets
import time
from dataclasses import dataclass, field

from .api import (
    HumanVerification,
    HumanVerificationRequired,
    ProtonApi,
    ProtonApiError,
    Session,
    WrongCredentials,
    verify_url,
)
from .crypto import CryptoError, Key
from .srp import SrpError, hash_password, key_passphrase, make_proofs, read_modulus

PENDING_SECONDS = 5 * 60
# An attempt is gone once it times out or its last step ran, whatever the outcome.
GONE = "This sign-in has expired or already finished. Start again."
TOTP = 1  # bit in the 2FA "Enabled" field
TWO_PASSWORD_MODE = 2

CONNECTED = "connected"
TWO_FA_REQUIRED = "2fa_required"
VERIFICATION_REQUIRED = "verification_required"


class SignInError(ProtonApiError):
    """A sign-in step failed with a message that is safe to show."""

    def __init__(self, message: str, http_status: int = 400) -> None:
        super().__init__(message)
        self.http_status = http_status


@dataclass
class Pending:
    id: str
    username: str = field(repr=False)
    password: str = field(repr=False)
    mailbox_password: str | None = field(repr=False)
    session: Session | None = field(default=None, repr=False)  # set while waiting for 2FA
    hv_token: str | None = field(default=None, repr=False)  # set while waiting for the human check
    hv_methods: list[str] = field(default_factory=list)
    expires: float = 0.0


@dataclass
class Result:
    state: str
    attempt_id: str | None = None
    session: Session | None = field(default=None, repr=False)
    label: str | None = None
    verify_url: str | None = field(default=None, repr=False)


class SignIns:
    """Runs sign-ins and keeps the ones waiting for a 2FA code or a human check."""

    def __init__(self, api: ProtonApi, clock=time.monotonic) -> None:
        self.api = api
        self.clock = clock
        self._pending: dict[str, Pending] = {}

    def _expire(self) -> None:
        now = self.clock()
        for attempt_id in [k for k, p in self._pending.items() if p.expires <= now]:
            del self._pending[attempt_id]

    async def start(self, username: str, password: str, mailbox_password: str | None = None) -> Result:
        self._expire()
        username = username.strip()
        if not username or not password:
            raise SignInError("Enter your Proton username and password.")
        return await self._sign_in(username, password, mailbox_password, None)

    async def submit_verification(self, attempt_id: str, token: str | None = None) -> Result:
        """Retry a sign-in after the person solved Proton's human check.

        Proton may accept its original token once the check is solved, or its
        page may hand back a new one, which the person pastes as `token`.
        """
        self._expire()
        pending = self._pending.get(attempt_id)
        if pending is None or pending.hv_token is None:
            raise SignInError(GONE)
        token = (token or "").strip() or pending.hv_token
        token_type = "captcha" if "captcha" in pending.hv_methods or not pending.hv_methods else pending.hv_methods[0]
        del self._pending[attempt_id]
        return await self._sign_in(pending.username, pending.password, pending.mailbox_password,
                                   HumanVerification(token, token_type), pending.expires, attempt_id)

    async def _sign_in(self, username: str, password: str, mailbox_password: str | None,
                       human: HumanVerification | None, expires: float | None = None,
                       attempt_id: str | None = None) -> Result:
        try:
            info = await self.api.call("POST", "core/v4/auth/info", json_body={"Username": username}, human=human)
            modulus = read_modulus(info["Modulus"])
            hashed = hash_password(password, info["Salt"], modulus, int(info.get("Version", 4)))
            proofs = make_proofs(hashed, modulus, base64.b64decode(info["ServerEphemeral"]))
            auth = await self.api.call(
                "POST",
                "core/v4/auth",
                json_body={
                    "Username": username,
                    "ClientEphemeral": base64.b64encode(proofs.client_ephemeral).decode(),
                    "ClientProof": base64.b64encode(proofs.client_proof).decode(),
                    "SRPSession": info["SRPSession"],
                },
                human=human,
            )
        except WrongCredentials:
            raise SignInError("Proton did not accept that username and password.", 401) from None
        except HumanVerificationRequired as exc:
            if not exc.token:
                raise SignInError("Proton wants a human check but didn't say how. Try again later.") from None
            # Still not solved: keep the attempt id the person already has.
            pending = Pending(
                id=attempt_id or secrets.token_urlsafe(16),
                username=username,
                password=password,
                mailbox_password=mailbox_password,
                hv_token=exc.token,
                hv_methods=exc.methods,
                expires=expires if expires is not None else self.clock() + PENDING_SECONDS,
            )
            self._pending[pending.id] = pending
            return Result(VERIFICATION_REQUIRED, attempt_id=pending.id, verify_url=verify_url(exc.token, exc.methods))
        except SrpError as exc:
            raise SignInError(str(exc)) from None
        except (KeyError, ValueError, TypeError):
            raise SignInError("Proton answered in a way openCal does not understand.") from None

        if base64.b64decode(auth.get("ServerProof", "")) != proofs.expected_server_proof:
            raise SignInError("Proton's answer could not be verified, so openCal stopped.")

        session = Session(uid=auth["UID"], access_token=auth["AccessToken"], refresh_token=auth["RefreshToken"])
        if auth.get("PasswordMode") == TWO_PASSWORD_MODE and not mailbox_password:
            await self._logout(session)
            raise SignInError("This Proton account has a second (mailbox) password. Enter it too.")

        enabled = int((auth.get("2FA") or {}).get("Enabled", 0))
        if enabled:
            if not enabled & TOTP:
                await self._logout(session)
                raise SignInError("openCal supports 2FA codes from an authenticator app, not security keys.")
            pending = Pending(
                id=secrets.token_urlsafe(16),
                username=username,
                password=password,
                mailbox_password=mailbox_password,
                session=session,
                expires=expires if expires is not None else self.clock() + PENDING_SECONDS,
            )
            self._pending[pending.id] = pending
            return Result(TWO_FA_REQUIRED, attempt_id=pending.id)

        return await self._finish(session, mailbox_password or password, username)

    async def submit_2fa(self, attempt_id: str, code: str) -> Result:
        self._expire()
        pending = self._pending.get(attempt_id)
        if pending is None or pending.session is None:
            raise SignInError(GONE)
        code = code.strip().replace(" ", "")
        if not code.isdigit():
            raise SignInError("Enter the 6-digit code from your authenticator app.")
        try:
            await self.api.call("POST", "core/v4/auth/2fa", json_body={"TwoFactorCode": code}, session=pending.session)
        except WrongCredentials:
            raise SignInError("That code didn't work. Try the newest one.", 401) from None
        del self._pending[attempt_id]
        return await self._finish(pending.session, pending.mailbox_password or pending.password, pending.username)

    async def _finish(self, session: Session, key_password: str, username: str) -> Result:
        try:
            user = (await self.api.call("GET", "core/v4/users", session=session))["User"]
            salts = (await self.api.call("GET", "core/v4/keys/salts", session=session)).get("KeySalts", [])
        except (KeyError, TypeError):
            raise SignInError("Proton answered in a way openCal does not understand.") from None
        salt_by_id = {s["ID"]: s.get("KeySalt") for s in salts}
        passphrases: dict[str, str] = {}
        for key in user.get("Keys", []):
            salt = salt_by_id.get(key["ID"])
            passphrase = key_passphrase(key_password, salt) if salt else key_password
            try:
                Key(key["PrivateKey"], passphrase)
            except CryptoError:
                continue
            passphrases[key["ID"]] = passphrase
        if not passphrases:
            await self._logout(session)
            raise SignInError("Signed in, but your Proton keys could not be unlocked. Check the mailbox password.")
        session.key_passphrases = passphrases
        session.changed = True
        return Result(CONNECTED, session=session, label=username)

    async def _logout(self, session: Session) -> None:
        try:
            await self.api.call("DELETE", "core/v4/auth", session=session, refresh=False)
        except ProtonApiError:
            pass

    async def logout(self, session: Session) -> None:
        await self._logout(session)
