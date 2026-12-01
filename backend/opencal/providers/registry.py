"""Picks the provider for each source and decrypts what it needs."""

from __future__ import annotations

import sqlite3
from pathlib import Path

import httpx

from ..proton.api import ProtonApi, Session
from ..secrets import SecretBox, SecretError
from .base import CalendarProvider, ProviderError, ReconnectNeeded, Source
from .file_import import FileImportProvider
from .proton import ProtonAccountProvider
from .share_link import ShareLinkProvider


class Providers:
    def __init__(
        self,
        client: httpx.AsyncClient,
        secret_box: SecretBox,
        imports_dir: Path,
        proton_api: ProtonApi | None = None,
    ) -> None:
        self.secret_box = secret_box
        self.share_link = ShareLinkProvider(client)
        self.files = FileImportProvider(imports_dir)
        self.proton_api = proton_api or ProtonApi(client)

    def proton(self, account: sqlite3.Row) -> ProtonAccountProvider:
        if account["provider"] != "proton" or account["auth_type"] != "password" or not account["secret"]:
            raise ProviderError("This account is not a Proton sign-in")
        try:
            session = Session.from_secret(self.secret_box.decrypt(account["secret"]))
        except (SecretError, ValueError, TypeError):
            raise ReconnectNeeded("The saved Proton sign-in could not be read. Sign in again.") from None
        return ProtonAccountProvider(self.proton_api, session)

    def for_source(self, row: sqlite3.Row, account: sqlite3.Row) -> CalendarProvider:
        if row["auth_type"] == "share_link":
            return self.share_link
        if row["auth_type"] == "file":
            return self.files
        if row["provider"] == "proton" and row["auth_type"] == "password":
            return self.proton(account)
        raise ProviderError("openCal can't read this kind of calendar yet")

    def source(self, row: sqlite3.Row, timezone: str | None) -> Source:
        try:
            remote_ref = self.secret_box.decrypt(row["remote_ref"])
        except SecretError:
            raise ProviderError("The saved calendar address could not be read. Add the calendar again.") from None
        return Source(row["id"], remote_ref, timezone)

    def changed_session(self, provider: CalendarProvider) -> str | None:
        """The encrypted session to save, if signing in refreshed it."""
        if isinstance(provider, ProtonAccountProvider) and provider.session.changed:
            provider.session.changed = False
            return self.secret_box.encrypt(provider.session.to_secret())
        return None
