"""Outlook sign-in with Microsoft's device code flow, and the tokens it gives.

The wall shows a short code and a QR code of microsoft.com/devicelogin. The
person signs in on a phone and allows openCal, while openCal asks
Microsoft's token endpoint every few seconds whether that happened. See
docs/auth.md and page 12 of diagrams/opencal.drawio.

The device code and tokens are secrets: they are kept in memory or
encrypted, and never logged, returned or put in an error message.
"""

from __future__ import annotations

import asyncio
import json
import secrets
import time
from collections.abc import Awaitable, Callable
from dataclasses import dataclass, field

import httpx

from .providers.base import ProviderError, ReconnectNeeded

AUTHORITY = "https://login.microsoftonline.com/common/oauth2/v2.0"
GRAPH = "https://graph.microsoft.com/v1.0"
# Asked once, so turning on writing later needs no second sign-in.
SCOPES = "Calendars.ReadWrite User.Read offline_access"
DEVICE_GRANT = "urn:ietf:params:oauth:grant-type:device_code"

WAITING, CONNECTED, EXPIRED, DECLINED, FAILED = "waiting", "connected", "expired", "declined", "failed"
KEEP_FINISHED = 5 * 60  # seconds a finished attempt still answers status

NOT_SET_UP = "Outlook sign-in isn't set up on this openCal yet."
UNREACHABLE = "Couldn't reach Microsoft. Check the internet connection and try again."
SIGN_IN_AGAIN = "Outlook needs you to sign in again."


class MicrosoftError(Exception):
    """A safe message about a sign-in that could not start."""

    def __init__(self, message: str, status: int = 502) -> None:
        super().__init__(message)
        self.status = status


@dataclass
class MicrosoftTokens:
    access_token: str = field(repr=False)
    refresh_token: str = field(repr=False)
    expires_at: float
    changed: bool = False

    @classmethod
    def from_response(cls, data: dict) -> MicrosoftTokens:
        return cls(data["access_token"], data["refresh_token"], time.time() + int(data.get("expires_in", 3600)))

    def to_secret(self) -> str:
        return json.dumps({"access_token": self.access_token, "refresh_token": self.refresh_token,
                           "expires_at": self.expires_at})

    @classmethod
    def from_secret(cls, secret: str) -> MicrosoftTokens:
        data = json.loads(secret)
        return cls(data["access_token"], data["refresh_token"], float(data["expires_at"]))

    async def fresh(self, client: httpx.AsyncClient, client_id: str, force: bool = False) -> str:
        """An access token that works for at least another minute, refreshing it if needed.

        Microsoft hands back a new refresh token each time; `changed` tells the
        caller to save it.
        """
        if not force and self.expires_at - 60 > time.time():
            return self.access_token
        try:
            response = await client.post(f"{AUTHORITY}/token", data={
                "client_id": client_id, "grant_type": "refresh_token",
                "refresh_token": self.refresh_token, "scope": SCOPES,
            })
        except httpx.HTTPError:
            raise ProviderError(UNREACHABLE) from None
        if response.status_code in (400, 401):
            raise ReconnectNeeded(SIGN_IN_AGAIN)
        if response.status_code != 200:
            raise ProviderError("Microsoft didn't answer. Try again later.")
        data = response.json()
        self.access_token = data["access_token"]
        self.refresh_token = data.get("refresh_token") or self.refresh_token
        self.expires_at = time.time() + int(data.get("expires_in", 3600))
        self.changed = True
        return self.access_token


@dataclass
class Attempt:
    id: str
    device_code: str = field(repr=False)
    user_code: str
    verification_uri: str
    interval: int
    expires_at: float
    state: str = WAITING
    account_id: int | None = None
    finished_at: float | None = None
    task: asyncio.Task | None = field(default=None, repr=False)

    def public(self) -> dict:
        return {
            "state": self.state,
            "attempt_id": self.id,
            "user_code": self.user_code if self.state == WAITING else None,
            "verification_uri": self.verification_uri,
            "expires_in": max(0, int(self.expires_at - time.time())),
            "account_id": self.account_id,
        }


# Saves a new account (or refreshes an existing one) and returns its id.
SaveAccount = Callable[[MicrosoftTokens, str], int]


class MicrosoftSignIn:
    def __init__(
        self,
        client: httpx.AsyncClient,
        client_id: str | None,
        save: SaveAccount,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self.client = client
        self.client_id = client_id
        self.save = save
        self.sleep = sleep
        self.attempts: dict[str, Attempt] = {}

    async def start(self) -> dict:
        if not self.client_id:
            raise MicrosoftError(NOT_SET_UP, 503)
        self._forget_old()
        try:
            response = await self.client.post(f"{AUTHORITY}/devicecode",
                                              data={"client_id": self.client_id, "scope": SCOPES})
        except httpx.HTTPError:
            raise MicrosoftError(UNREACHABLE) from None
        if response.status_code != 200:
            raise MicrosoftError("Microsoft wouldn't start a sign-in. Try again later.")
        data = response.json()
        attempt = Attempt(
            id=secrets.token_urlsafe(16),
            device_code=data["device_code"],
            user_code=data["user_code"],
            verification_uri=data.get("verification_uri", "https://microsoft.com/devicelogin"),
            interval=max(1, int(data.get("interval", 5))),
            expires_at=time.time() + min(int(data.get("expires_in", 900)), 900),
        )
        self.attempts[attempt.id] = attempt
        attempt.task = asyncio.create_task(self._wait(attempt))
        return attempt.public()

    def status(self, attempt_id: str) -> dict | None:
        attempt = self.attempts.get(attempt_id)
        if attempt is None:
            return None
        if attempt.state == WAITING and time.time() >= attempt.expires_at:
            self._finish(attempt, EXPIRED)
        return attempt.public()

    def cancel(self, attempt_id: str) -> bool:
        attempt = self.attempts.pop(attempt_id, None)
        if attempt is None:
            return False
        if attempt.task and not attempt.task.done():
            attempt.task.cancel()
        return True

    async def close(self) -> None:
        for attempt_id in list(self.attempts):
            self.cancel(attempt_id)

    # ------------------------------------------------------------ inside

    def _finish(self, attempt: Attempt, state: str) -> None:
        attempt.state = state
        attempt.finished_at = time.time()
        attempt.device_code = ""

    def _forget_old(self) -> None:
        now = time.time()
        for attempt in list(self.attempts.values()):
            if attempt.finished_at and now - attempt.finished_at > KEEP_FINISHED:
                self.attempts.pop(attempt.id, None)
            elif attempt.state == WAITING and now >= attempt.expires_at:
                self.cancel(attempt.id)

    async def _wait(self, attempt: Attempt) -> None:
        interval = attempt.interval
        while attempt.state == WAITING:
            await self.sleep(interval)
            if time.time() >= attempt.expires_at:
                self._finish(attempt, EXPIRED)
                return
            try:
                response = await self.client.post(f"{AUTHORITY}/token", data={
                    "client_id": self.client_id, "grant_type": DEVICE_GRANT, "device_code": attempt.device_code,
                })
            except httpx.HTTPError:
                continue  # a dropped request; ask again next time
            if response.status_code == 200:
                await self._connected(attempt, MicrosoftTokens.from_response(response.json()))
                return
            error = _error_code(response)
            if error == "authorization_pending":
                continue
            if error == "slow_down":
                interval += 5
            elif error in ("authorization_declined", "access_denied"):
                self._finish(attempt, DECLINED)
                return
            elif error in ("expired_token", "bad_verification_code"):
                self._finish(attempt, EXPIRED)
                return
            else:
                self._finish(attempt, FAILED)
                return

    async def _connected(self, attempt: Attempt, tokens: MicrosoftTokens) -> None:
        try:
            me = await self.client.get(f"{GRAPH}/me", params={"$select": "mail,userPrincipalName,displayName"},
                                       headers={"Authorization": f"Bearer {tokens.access_token}"})
            data = me.json() if me.status_code == 200 else {}
        except (httpx.HTTPError, ValueError):
            data = {}
        label = data.get("mail") or data.get("userPrincipalName") or data.get("displayName") or "Outlook"
        try:
            attempt.account_id = self.save(tokens, label)
        except Exception:
            self._finish(attempt, FAILED)
            return
        self._finish(attempt, CONNECTED)


def _error_code(response: httpx.Response) -> str:
    try:
        return str(response.json().get("error", ""))
    except ValueError:
        return ""
