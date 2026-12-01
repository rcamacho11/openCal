"""A small client for Proton's private API, with session refresh.

Every error is a `ProviderError` with a message picked here. Proton's own
error text and httpx's exception text are never passed through, so no URL,
token or account detail can reach a log, the database or the screen.
"""

from __future__ import annotations

import json
import os
from dataclasses import asdict, dataclass, field

import httpx

from ..providers.base import ProviderError

API_BASE = os.environ.get("OPENCAL_PROTON_API", "https://calendar.proton.me/api")
# Proton checks which app is calling. openCal says who it is rather than
# pretending to be one of Proton's own apps.
APP_VERSION = os.environ.get("OPENCAL_PROTON_APPVERSION", "Other")
TIMEOUT_SECONDS = 30

OK_CODES = {1000, 1001}
CODE_WRONG_CREDENTIALS = 8002
CODE_HUMAN_VERIFICATION = 9001
CODES_APP_VERSION = {5003, 5005}
CODE_RATE_LIMITED = 2028


class ProtonApiError(ProviderError):
    """Proton refused a request, or couldn't be reached. `code` is Proton's code, if any."""

    def __init__(self, message: str, code: int | None = None, status: int | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.status = status


class ProtonAuthError(ProtonApiError):
    """The session is gone and can't be refreshed. The account needs a new sign-in."""


class WrongCredentials(ProtonApiError):
    pass


class HumanVerificationRequired(ProtonApiError):
    pass


@dataclass
class Session:
    """What openCal keeps after signing in. Never holds the password.

    `key_passphrases` maps each user key id to the passphrase that unlocks it,
    which is derived from the password with bcrypt.
    """

    uid: str = field(repr=False)
    access_token: str = field(repr=False)
    refresh_token: str = field(repr=False)
    key_passphrases: dict[str, str] = field(default_factory=dict, repr=False)
    changed: bool = field(default=False, compare=False)

    def to_secret(self) -> str:
        data = asdict(self)
        data.pop("changed")
        return json.dumps(data)

    @classmethod
    def from_secret(cls, secret: str) -> Session:
        return cls(**json.loads(secret))


def _message_for(code: int | None, status: int) -> ProtonApiError:
    if code == CODE_HUMAN_VERIFICATION:
        return HumanVerificationRequired(
            "Proton wants to check that a person is signing in. Sign in to Proton once in a "
            "web browser on this network, then try again.", code, status)
    if code == CODE_WRONG_CREDENTIALS:
        return WrongCredentials("Proton did not accept that sign-in.", code, status)
    if code in CODES_APP_VERSION:
        return ProtonApiError("Proton no longer accepts this version of openCal.", code, status)
    if code == CODE_RATE_LIMITED or status == 429:
        return ProtonApiError("Proton asked openCal to slow down. It will try again later.", code, status)
    if status == 401:
        return ProtonAuthError("Proton signed openCal out. Sign in again.", code, status)
    if status >= 500:
        return ProtonApiError(f"Proton had a problem (HTTP {status}).", code, status)
    suffix = f" (code {code})" if code is not None else f" (HTTP {status})"
    return ProtonApiError("Proton refused the request" + suffix + ".", code, status)


class ProtonApi:
    def __init__(self, client: httpx.AsyncClient, base: str = API_BASE, app_version: str = APP_VERSION) -> None:
        self.client = client
        self.base = base.rstrip("/")
        self.app_version = app_version

    def _headers(self, session: Session | None) -> dict[str, str]:
        headers = {
            "x-pm-appversion": self.app_version,
            "Accept": "application/vnd.protonmail.v1+json",
            "User-Agent": "opencal",
        }
        if session is not None:
            headers["x-pm-uid"] = session.uid
            headers["Authorization"] = f"Bearer {session.access_token}"
        return headers

    async def call(
        self,
        method: str,
        path: str,
        *,
        json_body: dict | None = None,
        params: dict | None = None,
        session: Session | None = None,
        refresh: bool = True,
    ) -> dict:
        message: ProtonApiError | None = None
        try:
            response = await self.client.request(
                method,
                f"{self.base}/{path.lstrip('/')}",
                json=json_body,
                params=params,
                headers=self._headers(session),
                timeout=TIMEOUT_SECONDS,
            )
        except httpx.TimeoutException:
            message = ProtonApiError("Timed out reaching Proton.")
        except httpx.TransportError as exc:
            message = ProtonApiError(f"Could not reach Proton ({type(exc).__name__}).")
        except Exception as exc:  # anything else httpx raises carries the URL
            message = ProtonApiError(f"Could not reach Proton ({type(exc).__name__}).")
        if message is not None:
            raise message

        try:
            body = response.json()
        except ValueError:
            body = {}
        code = body.get("Code") if isinstance(body, dict) else None

        if response.status_code == 401 and session is not None and refresh:
            await self.refresh(session)
            return await self.call(method, path, json_body=json_body, params=params, session=session, refresh=False)
        if response.status_code >= 400 or (code is not None and code not in OK_CODES):
            raise _message_for(code, response.status_code)
        return body

    async def refresh(self, session: Session) -> None:
        try:
            body = await self.call(
                "POST",
                "auth/v4/refresh",
                json_body={
                    "UID": session.uid,
                    "RefreshToken": session.refresh_token,
                    "ResponseType": "token",
                    "GrantType": "refresh_token",
                    "RedirectURI": "https://protonmail.ch",
                },
                session=session,
                refresh=False,
            )
        except ProtonApiError as exc:
            if exc.status is not None and exc.status < 500 and exc.code != CODE_RATE_LIMITED:
                raise ProtonAuthError("Proton signed openCal out. Sign in again.", exc.code, exc.status) from None
            raise
        session.access_token = body["AccessToken"]
        session.refresh_token = body["RefreshToken"]
        session.changed = True
