"""iCloud calendars over CalDAV, with an app-specific password.

openCal never asks for the Apple ID password. The app-specific password goes
only to Apple, as Basic auth over HTTPS. See docs/integrations.md and page
13 of diagrams/opencal.drawio.

Sign-in finds the account's principal and its calendar home. Reading asks
each calendar for every event in the sync window (a calendar-query REPORT)
and returns them as one .ics file, with each event's URL kept as its remote
id. Writing uses PUT and DELETE with the event's ETag, so a change made on
an iPhone in the meantime is never overwritten.
"""

from __future__ import annotations

import json
import uuid
import xml.etree.ElementTree as ET
from datetime import date, datetime, timezone
from urllib.parse import urljoin
from zoneinfo import ZoneInfo

import httpx
import icalendar

from ..ics import REMOTE_ID_PROPERTY, expansion_window
from .base import CalendarProvider, EventFields, EventRef, ProviderError, ReconnectNeeded, Scope, Source

SERVER = "https://caldav.icloud.com/"
PRODID = "-//openCal//iCloud//EN"
NS = {"d": "DAV:", "c": "urn:ietf:params:xml:ns:caldav", "a": "http://apple.com/ns/ical/"}

UNREACHABLE = "Couldn't reach iCloud. Check the internet connection and try again."
REFUSED = "Apple didn't accept that email and app-specific password."
SIGN_IN_AGAIN = "iCloud needs a new app-specific password. Sign in again."
CONFUSED = "iCloud answered in a way openCal does not understand."
CHANGED = "This event changed in iCloud. Try again after the next sync."

PRINCIPAL = """<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:"><d:prop><d:current-user-principal/></d:prop></d:propfind>"""
HOME = """<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><c:calendar-home-set/></d:prop></d:propfind>"""
CALENDARS = """<?xml version="1.0" encoding="utf-8"?>
<d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav" xmlns:a="http://apple.com/ns/ical/">
<d:prop><d:resourcetype/><d:displayname/><a:calendar-color/><c:supported-calendar-component-set/>
<d:current-user-privilege-set/></d:prop></d:propfind>"""
QUERY = """<?xml version="1.0" encoding="utf-8"?>
<c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav">
<d:prop><d:getetag/><c:calendar-data/></d:prop>
<c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT">
<c:time-range start="{start}" end="{end}"/></c:comp-filter></c:comp-filter></c:filter>
</c:calendar-query>"""


class SignInRefused(ProviderError):
    """Apple refused the email or app-specific password while signing in."""


def _stamp(moment: datetime) -> str:
    return moment.astimezone(timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def _parse_time(value: str, all_day: bool, tz: str | None) -> date | datetime:
    if all_day:
        return date.fromisoformat(value[:10])
    moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(ZoneInfo(tz)) if tz else moment.astimezone(timezone.utc)


def _xml(response: httpx.Response) -> ET.Element:
    try:
        return ET.fromstring(response.content)
    except ET.ParseError:
        raise ProviderError(CONFUSED) from None


def _href(root: ET.Element, path: str) -> str:
    node = root.find(f".//{path}/d:href", NS)
    if node is None or not (node.text or "").strip():
        raise ProviderError(CONFUSED)
    return node.text.strip()


class ICloudProvider(CalendarProvider):
    kind = "icloud"
    can_write = True

    def __init__(self, client: httpx.AsyncClient, apple_id: str, app_password: str, home_url: str | None = None) -> None:
        self.client = client
        self.apple_id = apple_id
        self.app_password = app_password
        self.home_url = home_url

    def __repr__(self) -> str:  # never show the password in a traceback
        return "ICloudProvider()"

    def to_secret(self) -> str:
        return json.dumps({"apple_id": self.apple_id, "app_password": self.app_password, "home_url": self.home_url})

    @classmethod
    def from_secret(cls, client: httpx.AsyncClient, secret: str) -> ICloudProvider:
        data = json.loads(secret)
        return cls(client, data["apple_id"], data["app_password"], data["home_url"])

    async def _call(self, method: str, url: str, refused: str = SIGN_IN_AGAIN, ok=(200, 201, 204, 207),
                    **kwargs) -> httpx.Response:
        try:
            response = await self.client.request(method, url, auth=(self.apple_id, self.app_password), **kwargs)
        except httpx.HTTPError:
            raise ProviderError(UNREACHABLE) from None
        if response.status_code == 401:
            raise (SignInRefused if refused == REFUSED else ReconnectNeeded)(refused)
        if response.status_code == 412:
            raise ProviderError(CHANGED)
        if response.status_code == 403:
            raise ProviderError("iCloud didn't allow that. The calendar may be read-only.")
        if response.status_code == 404:
            raise ProviderError("This is no longer in iCloud.")
        if response.status_code not in ok:
            raise ProviderError("iCloud didn't answer. Try again later.")
        return response

    # ------------------------------------------------------------ signing in

    async def sign_in(self) -> str:
        """Check the password and find the calendar home. Raises `SignInRefused` on a 401."""
        response = await self._call("PROPFIND", SERVER, refused=REFUSED, headers={"Depth": "0"}, content=PRINCIPAL)
        principal = urljoin(str(response.url), _href(_xml(response), "d:current-user-principal"))
        response = await self._call("PROPFIND", principal, refused=REFUSED, headers={"Depth": "0"}, content=HOME)
        self.home_url = urljoin(str(response.url), _href(_xml(response), "c:calendar-home-set"))
        return self.home_url

    # ------------------------------------------------------------ reading

    async def calendars(self) -> list[dict]:
        if not self.home_url:
            await self.sign_in()
        response = await self._call("PROPFIND", self.home_url, headers={"Depth": "1"}, content=CALENDARS)
        result = []
        for item in _xml(response).findall("d:response", NS):
            href = item.findtext("d:href", default="", namespaces=NS).strip()
            prop = item.find(".//d:propstat/d:prop", NS)
            if not href or prop is None or prop.find("d:resourcetype/c:calendar", NS) is None:
                continue
            components = [c.get("name") for c in prop.findall("c:supported-calendar-component-set/c:comp", NS)]
            if components and "VEVENT" not in components:
                continue  # a reminders list
            privileges = {p.tag.split("}")[-1] for p in prop.findall("d:current-user-privilege-set/d:privilege/*", NS)}
            color = (prop.findtext("a:calendar-color", default="", namespaces=NS) or "").strip()[:7] or None
            result.append({
                "id": urljoin(str(response.url), href),
                "name": (prop.findtext("d:displayname", default="", namespaces=NS) or "").strip() or "Calendar",
                "color": color,
                "can_write": bool(privileges & {"write", "write-content", "all"}) or not privileges,
            })
        return result

    async def _objects(self, calendar_url: str) -> list[tuple[str, str]]:
        start, end = expansion_window(datetime.now(timezone.utc))
        body = QUERY.format(start=_stamp(start), end=_stamp(end))
        response = await self._call("REPORT", calendar_url, headers={"Depth": "1"}, content=body)
        found = []
        for item in _xml(response).findall("d:response", NS):
            href = item.findtext("d:href", default="", namespaces=NS).strip()
            data = item.findtext(".//c:calendar-data", default="", namespaces=NS)
            if href and data.strip():
                found.append((urljoin(str(response.url), href), data))
        return found

    async def fetch(self, source: Source) -> bytes:
        calendar = icalendar.Calendar()
        calendar.add("VERSION", "2.0")
        calendar.add("PRODID", PRODID)
        timezones: set[str] = set()
        for href, data in await self._objects(source.remote_ref):
            try:
                part = icalendar.Calendar.from_ical(data)
            except Exception:
                continue  # one broken event shouldn't hide the rest
            for component in part.subcomponents:
                if component.name == "VTIMEZONE":
                    tzid = str(component.get("TZID", ""))
                    if tzid not in timezones:
                        timezones.add(tzid)
                        calendar.add_component(component)
                elif component.name == "VEVENT":
                    component[REMOTE_ID_PROPERTY] = href
                    calendar.add_component(component)
        return calendar.to_ical()

    # ------------------------------------------------------------ writing

    async def _get(self, href: str) -> tuple[icalendar.Calendar, str | None]:
        response = await self._call("GET", href)
        try:
            return icalendar.Calendar.from_ical(response.content), response.headers.get("ETag")
        except Exception:
            raise ProviderError(CONFUSED) from None

    async def _put(self, href: str, calendar: icalendar.Calendar, etag: str | None = None, new: bool = False) -> None:
        headers = {"Content-Type": "text/calendar; charset=utf-8"}
        if new:
            headers["If-None-Match"] = "*"
        elif etag:
            headers["If-Match"] = etag
        await self._call("PUT", href, headers=headers, content=calendar.to_ical())

    @staticmethod
    def _fill(event: icalendar.Event, fields: EventFields, tz: str | None,
              start: date | datetime | None = None, end: date | datetime | None = None) -> None:
        for key in ("DTSTART", "DTEND", "DURATION", "SUMMARY", "LOCATION", "DESCRIPTION", "DTSTAMP"):
            event.pop(key, None)
        event.add("DTSTART", start if start is not None else _parse_time(fields.start, fields.all_day, tz))
        event.add("DTEND", end if end is not None else _parse_time(fields.end, fields.all_day, tz))
        event.add("SUMMARY", fields.title)
        if fields.location:
            event.add("LOCATION", fields.location)
        if fields.description:
            event.add("DESCRIPTION", fields.description)
        event.add("DTSTAMP", datetime.now(timezone.utc))
        sequence = int(event.get("SEQUENCE", 0)) + 1
        event.pop("SEQUENCE", None)
        event.add("SEQUENCE", sequence)

    async def create_event(self, source: Source, fields: EventFields) -> None:
        uid = str(uuid.uuid4()).upper()
        calendar = icalendar.Calendar()
        calendar.add("VERSION", "2.0")
        calendar.add("PRODID", PRODID)
        event = icalendar.Event()
        event.add("UID", uid)
        self._fill(event, fields, source.timezone)
        calendar.add_component(event)
        base = source.remote_ref if source.remote_ref.endswith("/") else source.remote_ref + "/"
        await self._put(urljoin(base, f"{uid}.ics"), calendar, new=True)

    def _href(self, ref: EventRef) -> str:
        if not ref.remote_id:
            raise ProviderError("This event is no longer in iCloud.")
        return ref.remote_id

    @staticmethod
    def _split(calendar: icalendar.Calendar, ref: EventRef):
        events = [c for c in calendar.subcomponents if c.name == "VEVENT"]
        master = next((e for e in events if "RECURRENCE-ID" not in e), None)
        override = None
        if ref.recurrence_id is not None:
            for e in events:
                if "RECURRENCE-ID" in e and _same_moment(e.decoded("RECURRENCE-ID"), ref.recurrence_id):
                    override = e
        return master, override

    async def update_event(self, source: Source, ref: EventRef, fields: EventFields, scope: Scope) -> None:
        href = self._href(ref)
        calendar, etag = await self._get(href)
        master, override = self._split(calendar, ref)
        if ref.recurrence_id is not None and scope == "this":
            if override is None:
                override = icalendar.Event()
                override.add("UID", ref.uid)
                override.add("RECURRENCE-ID", _parse_time(ref.recurrence_id, ref.all_day, None))
                calendar.add_component(override)
            self._fill(override, fields, source.timezone)
        else:
            if master is None:
                raise ProviderError("This event is no longer in iCloud.")
            start = end = None
            if ref.recurrence_id is not None:
                # Move the whole series by as much as this occurrence moved.
                old_start = master.decoded("DTSTART")
                if isinstance(old_start, datetime) == (not fields.all_day):
                    new_start = _parse_time(fields.start, fields.all_day, source.timezone)
                    shift = new_start - _parse_time(ref.starts_at, ref.all_day, source.timezone)
                    start = old_start + shift
                    end = start + (_parse_time(fields.end, fields.all_day, source.timezone) - new_start)
            self._fill(master, fields, source.timezone, start, end)
        await self._put(href, calendar, etag)

    async def delete_event(self, source: Source, ref: EventRef, scope: Scope) -> None:
        href = self._href(ref)
        if ref.recurrence_id is None or scope == "series":
            _, etag = await self._get(href)
            await self._call("DELETE", href, headers={"If-Match": etag} if etag else {})
            return
        calendar, etag = await self._get(href)
        master, override = self._split(calendar, ref)
        if override is not None:
            calendar.subcomponents.remove(override)
        if master is None:
            if not any(c.name == "VEVENT" for c in calendar.subcomponents):
                await self._call("DELETE", href, headers={"If-Match": etag} if etag else {})
                return
        else:
            master.add("EXDATE", _parse_time(ref.recurrence_id, ref.all_day, None))
        await self._put(href, calendar, etag)


def _same_moment(value: date | datetime, stored: str) -> bool:
    """Whether a RECURRENCE-ID matches the one openCal stored (UTC time or date)."""
    if isinstance(value, datetime):
        if value.tzinfo is None:
            value = value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ") == stored
    return value.isoformat() == stored
