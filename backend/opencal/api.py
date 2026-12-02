"""HTTP API used by the Svelte UI. See docs/api.md.

Secrets (share links, passwords, sessions) can be sent in but are never
returned, logged or echoed in errors.
"""

from __future__ import annotations

import re
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Body, HTTPException, Query, Request, Response
from pydantic import BaseModel, Field, SecretStr, field_validator, model_validator

from . import db, repo, search
from .config import Config
from .ics import utc_iso
from .microsoft import MicrosoftError, MicrosoftSignIn
from .network import NetworkError, NetworkService
from .places import LocationService, PlaceError, PlaceService
from .proton.api import ProtonApiError
from .proton.signin import CONNECTED, SignInError, SignIns
from .providers.base import EventFields, ProviderError
from .providers.file_import import MAX_BYTES, ImportError_, check_file
from .providers.icloud import ICloudProvider, SignInRefused
from .providers.registry import Providers
from .providers.share_link import normalize_link
from .secrets import SecretBox
from .settings import Settings, load_settings, local_tz, save_settings
from .sync import Syncer
from .theme import theme_state
from .usb import UsbError, UsbFiles
from .writes import WriteError, WriteService

MAX_RANGE = timedelta(days=62)
HEX = re.compile(r"^#[0-9a-fA-F]{6}$")


def _color(value: str | None) -> str | None:
    if value is None or value in repo.PERSON_COLORS or HEX.match(value):
        return value
    raise ValueError("Pick one of the person colors, or a hex color like #2F6FEB")


class PersonIn(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    color: str = "blue"
    avatar: str | None = Field(default=None, max_length=200)

    @field_validator("color")
    @classmethod
    def _check_color(cls, value: str) -> str:
        return _color(value)


class PersonPatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=40)
    color: str | None = None
    avatar: str | None = Field(default=None, max_length=200)
    visible: bool | None = None
    sort_order: int | None = None

    @field_validator("color")
    @classmethod
    def _check_color(cls, value: str | None) -> str | None:
        return _color(value)


class SourceIn(BaseModel):
    name: str | None = Field(default=None, max_length=80)
    person_id: int | None = None
    url: SecretStr | None = None
    account_id: int | None = None
    calendar_id: str | None = Field(default=None, max_length=1000)
    writable: bool = False

    @model_validator(mode="after")
    def _one_kind(self):
        if (self.url is None) == (self.account_id is None or self.calendar_id is None):
            raise ValueError("Send either a share link, or a signed-in account and calendar")
        return self


class SourcePatch(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    person_id: int | None = None
    color_override: str | None = None
    enabled: bool | None = None
    writable: bool | None = None
    url: SecretStr | None = None

    @field_validator("color_override")
    @classmethod
    def _check_color(cls, value: str | None) -> str | None:
        return _color(value)


def _check_times(start: str, end: str, all_day: bool) -> None:
    try:
        if all_day:
            first, last = date.fromisoformat(start), date.fromisoformat(end)
        else:
            if not (start.endswith("Z") and end.endswith("Z")):
                raise ValueError
            first = datetime.fromisoformat(start.replace("Z", "+00:00"))
            last = datetime.fromisoformat(end.replace("Z", "+00:00"))
    except ValueError:
        raise ValueError("Times must be UTC like 2026-12-01T17:30:00Z, or dates for all-day events") from None
    if last < first or (all_day and last == first):
        raise ValueError("The end must be after the start")


class EventBody(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    start: str
    end: str
    all_day: bool = False
    location: str | None = Field(default=None, max_length=500)
    description: str | None = Field(default=None, max_length=5000)

    @model_validator(mode="after")
    def _times(self):
        _check_times(self.start, self.end, self.all_day)
        return self

    def fields(self) -> EventFields:
        return EventFields(self.title.strip(), self.start, self.end, self.all_day,
                           self.location or None, self.description or None)


class EventIn(EventBody):
    source_id: int


class EventPatch(EventBody):
    scope: Literal["this", "series"] = "series"


class ConnectIn(BaseModel):
    username: str = Field(min_length=1, max_length=200)
    password: SecretStr
    mailbox_password: SecretStr | None = None


class ICloudConnectIn(BaseModel):
    apple_id: str = Field(min_length=3, max_length=200)
    app_password: SecretStr = Field(max_length=100)

    @field_validator("apple_id")
    @classmethod
    def _check_apple_id(cls, value: str) -> str:
        value = value.strip()
        if "@" not in value:
            raise ValueError("Use the email address of your Apple ID")
        return value


class WifiConnectIn(BaseModel):
    ssid: str = Field(min_length=1, max_length=32)
    password: SecretStr | None = Field(default=None, max_length=63)
    hidden: bool = False

    @field_validator("ssid")
    @classmethod
    def _check_ssid(cls, value: str) -> str:
        if len(value.encode()) > 32 or "\0" in value:
            raise ValueError("A Wi-Fi name is at most 32 letters")
        return value


class LocationIn(BaseModel):
    """One of: a town from the list, typed coordinates (both None clears them), or Set automatically."""

    place_id: int | None = None
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    auto: bool | None = None

    @model_validator(mode="after")
    def _one_way(self) -> LocationIn:
        given = self.model_fields_set
        typed = given & {"latitude", "longitude"}
        ways = [bool("place_id" in given), bool(typed), bool("auto" in given)]
        if sum(ways) != 1:
            raise ValueError("Send a place_id, a latitude and longitude, or auto")
        if typed and (self.latitude is None) != (self.longitude is None):
            raise ValueError("Send both latitude and longitude, or neither")
        if "place_id" in given and self.place_id is None:
            raise ValueError("place_id is missing")
        if "auto" in given and self.auto is not True:
            raise ValueError("To turn Set automatically off, pick a town or type coordinates")
        return self


class UsbImportIn(BaseModel):
    file_id: str = Field(pattern=r"^[0-9a-f]{16}$")
    name: str = Field(default="Imported calendar", max_length=80)
    person_id: int | None = None


class TwoFactorIn(BaseModel):
    code: str = Field(min_length=6, max_length=10)


class VerifyIn(BaseModel):
    token: SecretStr | None = None  # only when Proton's page hands back a new token


# /docs would otherwise prefill {"token": "********"}, which Proton takes as a wrong answer.
VERIFY_EXAMPLES = {
    "solved": {"summary": "CAPTCHA solved", "value": {}},
    "pasted": {"summary": "Proton's page showed a new token", "value": {"token": "paste it here"}},
}


def _parse_instant(value: str) -> datetime:
    try:
        if len(value) == 10:
            return datetime.combine(date.fromisoformat(value), datetime.min.time(), timezone.utc)
        parsed = datetime.fromisoformat(value.replace("Z", "+00:00"))
    except ValueError:
        raise HTTPException(400, "start and end must be ISO 8601 dates or times") from None
    return parsed if parsed.tzinfo else parsed.replace(tzinfo=timezone.utc)


def build_router(
    config: Config,
    syncer: Syncer,
    secret_box: SecretBox,
    providers: Providers,
    signins: SignIns,
    writes: WriteService,
    network: NetworkService,
    usb: UsbFiles,
    microsoft: MicrosoftSignIn,
    places: PlaceService,
    location: LocationService,
) -> APIRouter:
    router = APIRouter()

    def connect():
        return db.connect(config.db_path)

    # ---------------------------------------------------------- screen

    @router.get("/status")
    def status():
        return {"sync_version": syncer.version, "syncing": syncer.running, "last_sync": syncer.last_run}

    @router.get("/theme")
    def theme():
        with connect() as conn:
            s = load_settings(conn)
        return theme_state(s.theme_mode, s.latitude, s.longitude, datetime.now(timezone.utc), local_tz(s))

    @router.get("/events")
    def events(start: str = Query(...), end: str = Query(...)):
        first, last = _parse_instant(start), _parse_instant(end)
        if last <= first:
            raise HTTPException(400, "end must be after start")
        if last - first > MAX_RANGE:
            raise HTTPException(400, "Ask for at most 62 days at a time")
        with connect() as conn:
            return repo.events_between(conn, utc_iso(first), utc_iso(last))

    @router.get("/events/search")
    def search_events(q: str = Query("", max_length=search.MAX_QUERY)):
        with connect() as conn:
            tz = local_tz(load_settings(conn))
            return search.search(conn, q, datetime.now(timezone.utc), tz)

    @router.get("/people")
    def people():
        with connect() as conn:
            return repo.list_people(conn)

    @router.patch("/people/{person_id}")
    def patch_person(person_id: int, body: PersonPatch):
        with connect() as conn:
            person = repo.update_person(conn, person_id, body.model_dump(exclude_unset=True))
        if person is None:
            raise HTTPException(404, "Person not found")
        syncer.bump()
        return person

    # ---------------------------------------------------------- people

    @router.post("/people", status_code=201)
    def add_person(body: PersonIn):
        with connect() as conn:
            person = repo.add_person(conn, body.name.strip(), body.color, body.avatar)
        syncer.bump()
        return person

    @router.delete("/people/{person_id}", status_code=204)
    def delete_person(person_id: int):
        with connect() as conn:
            if not repo.delete_person(conn, person_id):
                raise HTTPException(404, "Person not found")
        syncer.bump()
        return Response(status_code=204)

    # ---------------------------------------------------------- sources

    def _check_person(conn, person_id: int | None) -> None:
        if person_id is not None and repo.get_person(conn, person_id) is None:
            raise HTTPException(422, "That person doesn't exist")

    def _source(source_id: int) -> dict:
        with connect() as conn:
            row = repo.get_source_row(conn, source_id)
        if row is None:
            raise HTTPException(404, "Calendar not found")
        return repo.public_source(row)

    @router.get("/sources")
    def sources():
        with connect() as conn:
            return [repo.public_source(r) for r in repo.list_source_rows(conn)]

    @router.post("/sources", status_code=201)
    async def add_source(body: SourceIn):
        if body.url is not None:
            try:
                link = normalize_link(body.url.get_secret_value())
            except ValueError as exc:
                raise HTTPException(422, str(exc)) from None
            with connect() as conn:
                _check_person(conn, body.person_id)
                account_id = repo.ics_account(conn, "share_link")
                source_id = repo.insert_source(conn, account_id, body.person_id, (body.name or "Calendar").strip(),
                                               secret_box.encrypt(link))
            syncer.request_sync()
            return _source(source_id)

        with connect() as conn:
            _check_person(conn, body.person_id)
            account = _signed_in_account(conn, body.account_id)
        calendars = await _calendars(account)
        match = next((c for c in calendars if c["id"] == body.calendar_id), None)
        if match is None:
            raise HTTPException(404, "That calendar isn't in this account")
        with connect() as conn:
            source_id = repo.insert_source(conn, account["id"], body.person_id, (body.name or match["name"]).strip(),
                                           secret_box.encrypt(match["id"]))
            if body.writable and match["can_write"]:
                repo.update_source(conn, source_id, {"writable": True})
        await syncer.sync_source(source_id)
        return _source(source_id)

    async def _read_body(request: Request) -> bytes:
        data = bytearray()
        async for chunk in request.stream():
            data += chunk
            if len(data) > MAX_BYTES:
                raise HTTPException(413, f"The file is larger than {MAX_BYTES // (1024 * 1024)} MB")
        return bytes(data)

    async def _import(data: bytes, name: str, person_id: int | None) -> dict:
        try:
            check_file(data)
        except ImportError_ as exc:
            raise HTTPException(422, str(exc)) from None
        with connect() as conn:
            _check_person(conn, person_id)
            account_id = repo.ics_account(conn, "file")
            source_id = repo.insert_source(conn, account_id, person_id, name.strip() or "Imported calendar",
                                           secret_box.encrypt("pending"))
            file_name = providers.files.save(source_id, data)
            repo.update_source(conn, source_id, {"remote_ref": secret_box.encrypt(file_name),
                                                 "imported_at": utc_iso(datetime.now(timezone.utc))})
        await syncer.sync_source(source_id)
        return _source(source_id)

    @router.post("/sources/import", status_code=201)
    async def import_file(request: Request, name: str = Query("Imported calendar", max_length=80),
                          person_id: int | None = Query(None)):
        return await _import(await _read_body(request), name, person_id)

    @router.post("/sources/import/usb", status_code=201)
    async def import_usb(body: UsbImportIn):
        try:
            data = usb.read(body.file_id)
        except UsbError as exc:
            raise HTTPException(exc.status, str(exc)) from None
        return await _import(data, body.name, body.person_id)

    @router.post("/sources/{source_id}/import")
    async def replace_file(source_id: int, request: Request):
        data = await _read_body(request)
        with connect() as conn:
            row = repo.get_source_row(conn, source_id)
            if row is None:
                raise HTTPException(404, "Calendar not found")
            if row["auth_type"] != "file":
                raise HTTPException(422, "Only an imported calendar can take a new file")
            try:
                file_name = providers.files.save(source_id, data)
            except ImportError_ as exc:
                raise HTTPException(422, str(exc)) from None
            repo.update_source(conn, source_id, {"remote_ref": secret_box.encrypt(file_name),
                                                 "imported_at": utc_iso(datetime.now(timezone.utc))})
        await syncer.sync_source(source_id)
        return _source(source_id)

    @router.patch("/sources/{source_id}")
    def patch_source(source_id: int, body: SourcePatch):
        changes = body.model_dump(exclude_unset=True, exclude={"url"})
        with connect() as conn:
            row = repo.get_source_row(conn, source_id)
            if row is None:
                raise HTTPException(404, "Calendar not found")
            if "person_id" in changes:
                _check_person(conn, changes["person_id"])
            if changes.get("writable") and not repo.can_write(row):
                raise HTTPException(422, "openCal can only edit calendars from an account you signed in to")
            if body.url is not None:
                if row["auth_type"] != "share_link":
                    raise HTTPException(422, "Only a share link calendar takes a new link")
                try:
                    link = normalize_link(body.url.get_secret_value())
                except ValueError as exc:
                    raise HTTPException(422, str(exc)) from None
                changes["remote_ref"] = secret_box.encrypt(link)
                changes["sync_key"] = None
            repo.update_source(conn, source_id, changes)
        if body.url is not None or "enabled" in changes:
            syncer.request_sync()
        syncer.bump()
        return _source(source_id)

    @router.delete("/sources/{source_id}", status_code=204)
    def delete_source(source_id: int):
        with connect() as conn:
            row = repo.get_source_row(conn, source_id)
            if row is None:
                raise HTTPException(404, "Calendar not found")
            if row["auth_type"] == "file":
                try:
                    providers.files.remove(secret_box.decrypt(row["remote_ref"]))
                except Exception:
                    pass
            repo.delete_source(conn, source_id)
        syncer.bump()
        return Response(status_code=204)

    # ---------------------------------------------------------- accounts

    def _save_session_if_changed(provider, account_id) -> None:
        if provider is None:
            return
        session = providers.changed_secret(provider)
        if session:
            with connect() as conn:
                repo.save_account_secret(conn, account_id, session)

    def _signed_in_account(conn, account_id: int):
        account = repo.get_account_row(conn, account_id)
        if account is None or (account["provider"], account["auth_type"]) not in repo.WRITABLE:
            raise HTTPException(404, "Signed-in account not found")
        return account

    async def _calendars(account) -> list[dict]:
        provider = None
        try:
            provider = providers.for_account(account)
            calendars = await provider.calendars()
        except ProviderError as exc:
            raise HTTPException(502, str(exc)) from None
        finally:
            _save_session_if_changed(provider, account["id"])
        for calendar in calendars:
            calendar.setdefault("can_write", provider.can_write)
        return calendars

    @router.get("/accounts")
    def accounts():
        with connect() as conn:
            return repo.list_accounts(conn)

    def _signin_result(result) -> dict:
        if result.state != CONNECTED:
            return {"state": result.state, "attempt_id": result.attempt_id, "account_id": None,
                    "verify_url": result.verify_url}
        secret = secret_box.encrypt(result.session.to_secret())
        with connect() as conn:
            existing = next((a for a in repo.list_accounts(conn)
                             if a["provider"] == "proton" and a["label"] == result.label), None)
            if existing:
                repo.save_account_secret(conn, existing["id"], secret)
                repo.set_account_status(conn, existing["id"], "ok")
                account_id = existing["id"]
            else:
                account_id = repo.add_proton_account(conn, result.label, secret)
        syncer.request_sync()
        return {"state": CONNECTED, "attempt_id": None, "account_id": account_id, "verify_url": None}

    def _signin_error(exc: ProtonApiError) -> HTTPException:
        return HTTPException(exc.http_status if isinstance(exc, SignInError) else 502, str(exc))

    @router.post("/accounts/proton/connect")
    async def proton_connect(body: ConnectIn):
        try:
            result = await signins.start(
                body.username,
                body.password.get_secret_value(),
                body.mailbox_password.get_secret_value() if body.mailbox_password else None,
            )
        except ProtonApiError as exc:
            raise _signin_error(exc) from None
        return _signin_result(result)

    @router.post("/accounts/proton/connect/{attempt_id}/2fa")
    async def proton_2fa(attempt_id: str, body: TwoFactorIn):
        try:
            result = await signins.submit_2fa(attempt_id, body.code)
        except ProtonApiError as exc:
            raise _signin_error(exc) from None
        return _signin_result(result)

    @router.post("/accounts/proton/connect/{attempt_id}/verify")
    async def proton_verify(attempt_id: str, body: VerifyIn | None = Body(None, openapi_examples=VERIFY_EXAMPLES)):
        token = body.token.get_secret_value() if body and body.token else None
        try:
            result = await signins.submit_verification(attempt_id, token)
        except ProtonApiError as exc:
            raise _signin_error(exc) from None
        return _signin_result(result)

    @router.post("/accounts/microsoft/connect")
    async def microsoft_connect():
        try:
            return await microsoft.start()
        except MicrosoftError as exc:
            raise HTTPException(exc.status, str(exc)) from None

    @router.get("/accounts/microsoft/connect/{attempt_id}")
    def microsoft_status(attempt_id: str):
        state = microsoft.status(attempt_id)
        if state is None:
            raise HTTPException(404, "This sign-in has ended. Start again.")
        return state

    @router.delete("/accounts/microsoft/connect/{attempt_id}", status_code=204)
    def microsoft_cancel(attempt_id: str):
        microsoft.cancel(attempt_id)
        return Response(status_code=204)

    @router.post("/accounts/icloud/connect")
    async def icloud_connect(body: ICloudConnectIn):
        password = "".join(body.app_password.get_secret_value().split())
        provider = ICloudProvider(providers.client, body.apple_id, password)
        try:
            await provider.sign_in()
        except SignInRefused as exc:
            raise HTTPException(401, str(exc)) from None
        except ProviderError as exc:
            raise HTTPException(502, str(exc)) from None
        secret = secret_box.encrypt(provider.to_secret())
        with connect() as conn:
            account_id = repo.save_signed_in_account(conn, "icloud", "token", body.apple_id, secret)
        syncer.request_sync()
        return {"state": "connected", "account_id": account_id}

    @router.get("/accounts/{account_id}/calendars")
    async def account_calendars(account_id: int):
        with connect() as conn:
            account = _signed_in_account(conn, account_id)
        return await _calendars(account)

    @router.delete("/accounts/{account_id}", status_code=204)
    async def delete_account(account_id: int):
        with connect() as conn:
            account = repo.get_account_row(conn, account_id)
        if account is None:
            raise HTTPException(404, "Account not found")
        if account["provider"] == "proton":
            try:
                await signins.logout(providers.proton(account).session)
            except ProviderError:
                pass  # the session may already be gone; delete it here anyway
        with connect() as conn:
            if account["auth_type"] == "file":
                for row in repo.list_source_rows(conn):
                    if row["account_id"] == account_id:
                        try:
                            providers.files.remove(secret_box.decrypt(row["remote_ref"]))
                        except Exception:
                            pass
            repo.delete_account(conn, account_id)
        syncer.bump()
        return Response(status_code=204)

    # ---------------------------------------------------------- event writes

    def _write_error(exc: WriteError) -> HTTPException:
        return HTTPException(exc.status, exc.message)

    @router.post("/events", status_code=201)
    async def create_event(body: EventIn):
        try:
            await writes.create(body.source_id, body.fields())
        except WriteError as exc:
            raise _write_error(exc) from None
        return {"saved": True}

    @router.patch("/events/{event_id}")
    async def update_event(event_id: int, body: EventPatch):
        try:
            await writes.update(event_id, body.fields(), body.scope)
        except WriteError as exc:
            raise _write_error(exc) from None
        return {"saved": True}

    @router.delete("/events/{event_id}", status_code=204)
    async def delete_event(event_id: int, scope: Literal["this", "series"] = "series"):
        try:
            await writes.delete(event_id, scope)
        except WriteError as exc:
            raise _write_error(exc) from None
        return Response(status_code=204)

    # ---------------------------------------------------------- device

    def _network_error(exc: NetworkError) -> HTTPException:
        return HTTPException(exc.status, str(exc))

    @router.get("/network")
    async def network_status():
        return await network.status()

    @router.get("/wifi/networks")
    async def wifi_networks():
        try:
            return await network.scan()
        except NetworkError as exc:
            raise _network_error(exc) from None

    @router.post("/wifi/connect")
    async def wifi_connect(body: WifiConnectIn):
        password = body.password.get_secret_value() if body.password else None
        try:
            return await network.connect(body.ssid, password, body.hidden)
        except NetworkError as exc:
            raise _network_error(exc) from None

    @router.delete("/wifi", status_code=204)
    async def wifi_forget():
        try:
            await network.forget()
        except NetworkError as exc:
            raise _network_error(exc) from None
        return Response(status_code=204)

    @router.get("/usb/files")
    def usb_files():
        return usb.list()

    @router.get("/usb/files/{file_id}")
    def usb_file(file_id: str):
        try:
            return usb.preview(file_id)
        except UsbError as exc:
            raise HTTPException(exc.status, str(exc)) from None

    # ---------------------------------------------------------- location

    def _place_error(exc: PlaceError) -> HTTPException:
        return HTTPException(exc.status, str(exc))

    @router.get("/places")
    def search_places(q: str = Query("", max_length=80)):
        return [p.public() for p in places.search(q)]

    @router.get("/places/{place_id}")
    def place_details(place_id: int):
        try:
            return places.details(places.get(place_id))
        except PlaceError as exc:
            raise _place_error(exc) from None

    @router.get("/location")
    def get_location():
        return location.current()

    @router.put("/location")
    async def put_location(body: LocationIn):
        try:
            if body.auto:
                result = await location.automatic()
            elif body.place_id is not None:
                result = await location.save_place(places.get(body.place_id), auto=False)
            else:
                result = location.save_coordinates(body.latitude, body.longitude)
        except PlaceError as exc:
            raise _place_error(exc) from None
        syncer.request_sync()  # events are placed in days by the time zone
        return result

    @router.post("/location/auto")
    async def locate_now():
        try:
            result = await location.automatic()
        except PlaceError as exc:
            raise _place_error(exc) from None
        syncer.request_sync()
        return result

    # ---------------------------------------------------------- sync and settings

    @router.post("/sync", status_code=202)
    def sync_now():
        syncer.request_sync()
        return {"requested": True}

    @router.get("/sync/runs")
    def sync_runs(source_id: int | None = None):
        with connect() as conn:
            return repo.recent_runs(conn, source_id)

    @router.get("/settings")
    def get_settings() -> Settings:
        with connect() as conn:
            return load_settings(conn)

    @router.put("/settings")
    def put_settings(body: Settings) -> Settings:
        with connect() as conn:
            save_settings(conn, body)
        syncer.request_sync()
        return body

    return router
