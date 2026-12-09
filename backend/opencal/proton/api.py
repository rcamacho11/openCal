"""A small client for Proton's private API, with session refresh.

Every error is a `ProviderError` with a message picked here. Proton's own
error text and httpx's exception text are never passed through, so no URL,
token or account detail can reach a log, the database or the screen.
"""

from __future__ import annotations

import json
import os
import re
from dataclasses import asdict, dataclass, field

from urllib.parse import urlencode

import httpx

from ..providers.base import ProviderError

API_BASE = os.environ.get("OPENCAL_PROTON_API", "https://calendar.proton.me/api")
# Proton checks which app is calling. openCal says who it is rather than
# pretending to be one of Proton's own apps.
APP_VERSION = os.environ.get("OPENCAL_PROTON_APPVERSION", "Other")
TIMEOUT_SECONDS = 30
# Where the person solves Proton's human check, in a browser.
VERIFY_BASE = os.environ.get("OPENCAL_PROTON_VERIFY", "https://verify.proton.me/")

OK_CODES = {1000, 1001}
CODE_WRONG_CREDENTIALS = 8002
CODE_HUMAN_VERIFICATION = 9001
CODES_APP_VERSION = {5003, 5005}
CODE_RATE_LIMITED = 2028


# Said when Proton doesn't answer at all, most often because this device is offline.
UNREACHABLE = "openCal couldn't reach Proton. Check that you're online, then try again."


class ProtonApiError(ProviderError):
    """Proton refused a request, or couldn't be reached. `code` is Proton's code, if any.

    `request` (method and path, IDs masked) and `proton_message` (Proton's own
    error text) help debug a refusal. They stay out of `str()`, so they never
    reach the screen, a log or the database; only `make check-proton` prints them.
    """

    def __init__(self, message: str, code: int | None = None, status: int | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.status = status
        self.request: str | None = None
        self.proton_message: str | None = None


class ProtonAuthError(ProtonApiError):
    """The session is gone and can't be refreshed. The account needs a new sign-in."""


class WrongCredentials(ProtonApiError):
    pass


class HumanVerificationRequired(ProtonApiError):
    """Proton wants a person to solve a CAPTCHA. `token` is a secret: never log it."""

    def __init__(self, message: str, code: int | None, status: int | None,
                 token: str | None = None, methods: list[str] | None = None) -> None:
        super().__init__(message, code, status)
        self.token = token
        self.methods = methods or []


@dataclass(frozen=True)
class HumanVerification:
    """The token and method to send when retrying after the human check."""

    token: str = field(repr=False)
    token_type: str = "captcha"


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


def _masked(method: str, path: str) -> str:
    """`GET calendar/v1/{id}/events`: Proton's IDs are long base64 strings."""
    return f"{method} " + re.sub(r"[A-Za-z0-9_=-]{20,}", "{id}", path.lstrip("/"))


def _message_for(code: int | None, status: int, body: dict | None = None) -> ProtonApiError:
    error = _plain_message_for(code, status, body)
    text = (body or {}).get("Error")
    error.proton_message = text[:200] if isinstance(text, str) else None
    return error


def _plain_message_for(code: int | None, status: int, body: dict | None = None) -> ProtonApiError:
    if code == CODE_HUMAN_VERIFICATION:
        details = (body or {}).get("Details") or {}
        token = details.get("HumanVerificationToken")
        methods = details.get("HumanVerificationMethods")
        return HumanVerificationRequired(
            "Proton wants to check that a person is signing in. Solve the check on Proton's page, then try again.",
            code, status,
            token if isinstance(token, str) and token else None,
            [m for m in methods if isinstance(m, str)] if isinstance(methods, list) else [],
        )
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

    def _headers(self, session: Session | None, human: HumanVerification | None = None) -> dict[str, str]:
        headers = {
            "x-pm-appversion": self.app_version,
            "Accept": "application/vnd.protonmail.v1+json",
            "User-Agent": "opencal",
        }
        if session is not None:
            headers["x-pm-uid"] = session.uid
            headers["Authorization"] = f"Bearer {session.access_token}"
        if human is not None:
            headers["x-pm-human-verification-token"] = human.token
            headers["x-pm-human-verification-token-type"] = human.token_type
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
        human: HumanVerification | None = None,
    ) -> dict:
        message: ProtonApiError | None = None
        try:
            response = await self.client.request(
                method,
                f"{self.base}/{path.lstrip('/')}",
                json=json_body,
                params=params,
                headers=self._headers(session, human),
                timeout=TIMEOUT_SECONDS,
            )
        except httpx.TimeoutException:
            message = ProtonApiError(UNREACHABLE)
        except Exception:  # what httpx raises carries the URL, so only plain words go on
            message = ProtonApiError(UNREACHABLE)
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
            error = _message_for(code, response.status_code, body if isinstance(body, dict) else None)
            error.request = _masked(method, path)
            raise error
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


def verify_url(token: str, methods: list[str]) -> str:
    """The link to Proton's page where a person solves the human check."""
    return VERIFY_BASE + "?" + urlencode({"methods": ",".join(methods or ["captcha"]), "token": token})
