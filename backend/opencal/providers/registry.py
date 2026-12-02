"""Picks the provider for each source and decrypts what it needs."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import httpx

from ..microsoft import MicrosoftTokens
from ..proton.api import ProtonApi, Session
from ..secrets import SecretBox, SecretError
from .base import CalendarProvider, ProviderError, ReconnectNeeded, Source
from .file_import import FileImportProvider
from .icloud import ICloudProvider
from .outlook import OutlookProvider
from .proton import ProtonAccountProvider
from .share_link import ShareLinkProvider

# provider, auth_type of the accounts openCal signs in to
SIGNED_IN = {("proton", "password"), ("microsoft", "oauth"), ("icloud", "token")}
NAMES = {"proton": "Proton", "microsoft": "Outlook", "icloud": "iCloud"}


class Providers:
    def __init__(
        self,
        client: httpx.AsyncClient,
        secret_box: SecretBox,
        imports_dir: Path,
        proton_api: ProtonApi | None = None,
        microsoft_client_id: str | None = None,
    ) -> None:
        self.client = client
        self.secret_box = secret_box
        self.share_link = ShareLinkProvider(client)
        self.files = FileImportProvider(imports_dir)
        self.proton_api = proton_api or ProtonApi(client)
        self.microsoft_client_id = microsoft_client_id

    def _secret(self, account: sqlite3.Row) -> str:
        name = NAMES.get(account["provider"], "account")
        if not account["secret"]:
            raise ReconnectNeeded(f"The saved {name} sign-in is missing. Sign in again.")
        try:
            return self.secret_box.decrypt(account["secret"])
        except SecretError:
            raise ReconnectNeeded(f"The saved {name} sign-in could not be read. Sign in again.") from None

    def proton(self, account: sqlite3.Row) -> ProtonAccountProvider:
        if account["provider"] != "proton" or account["auth_type"] != "password" or not account["secret"]:
            raise ProviderError("This account is not a Proton sign-in")
        try:
            session = Session.from_secret(self._secret(account))
        except (ValueError, TypeError):
            raise ReconnectNeeded("The saved Proton sign-in could not be read. Sign in again.") from None
        return ProtonAccountProvider(self.proton_api, session)

    def outlook(self, account: sqlite3.Row) -> OutlookProvider:
        try:
            tokens = MicrosoftTokens.from_secret(self._secret(account))
        except (ValueError, TypeError, KeyError):
            raise ReconnectNeeded("The saved Outlook sign-in could not be read. Sign in again.") from None
        return OutlookProvider(self.client, self.microsoft_client_id, tokens)

    def icloud(self, account: sqlite3.Row) -> ICloudProvider:
        try:
            return ICloudProvider.from_secret(self.client, self._secret(account))
        except (ValueError, TypeError, KeyError):
            raise ReconnectNeeded("The saved iCloud sign-in could not be read. Sign in again.") from None

    def for_account(self, account: sqlite3.Row) -> CalendarProvider:
        """The provider of a signed-in account, which can also list its calendars."""
        kind = (account["provider"], account["auth_type"])
        if kind == ("proton", "password"):
            return self.proton(account)
        if kind == ("microsoft", "oauth"):
            return self.outlook(account)
        if kind == ("icloud", "token"):
            return self.icloud(account)
        raise ProviderError("This account has no calendars to pick from")

    def for_source(self, row: sqlite3.Row, account: sqlite3.Row) -> CalendarProvider:
        if row["auth_type"] == "share_link":
            return self.share_link
        if row["auth_type"] == "file":
            return self.files
        if (row["provider"], row["auth_type"]) in SIGNED_IN:
            return self.for_account(account)
        raise ProviderError("openCal can't read this kind of calendar yet")

    def source(self, row: sqlite3.Row, timezone: str | None) -> Source:
        try:
            remote_ref = self.secret_box.decrypt(row["remote_ref"])
        except SecretError:
            raise ProviderError("The saved calendar address could not be read. Add the calendar again.") from None
        return Source(row["id"], remote_ref, timezone)

    def changed_secret(self, provider: CalendarProvider | None) -> str | None:
        """The encrypted sign-in to save, if using the provider refreshed it."""
        if isinstance(provider, ProtonAccountProvider) and provider.session.changed:
            provider.session.changed = False
            return self.secret_box.encrypt(provider.session.to_secret())
        if isinstance(provider, OutlookProvider) and provider.tokens.changed:
            provider.tokens.changed = False
            return self.secret_box.encrypt(provider.tokens.to_secret())
        return None
