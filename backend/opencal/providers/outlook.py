"""Outlook calendars through Microsoft Graph, after a device code sign-in.

Reading asks Graph for every occurrence in the sync window (`calendarView`)
and turns them into .ics, so parsing and storage are the same as for every
other service. An occurrence of a repeating event gets the series id as its
UID and a RECURRENCE-ID, so the editor can change one occurrence or the
whole series. Writing uses Graph's events API, only for calendars marked
writable. See docs/integrations.md and page 12 of diagrams/opencal.drawio.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from urllib.parse import quote

import httpx
import icalendar

from ..ics import REMOTE_ID_PROPERTY, expansion_window
from ..microsoft import GRAPH, UNREACHABLE, MicrosoftTokens
from .base import CalendarProvider, EventFields, EventRef, NotSupported, ProviderError, ReconnectNeeded, Scope, Source

PRODID = "-//openCal//Outlook//EN"
PAGE = 200
FIELDS = "id,iCalUId,subject,start,end,isAllDay,location,body,type,seriesMasterId,originalStart,isCancelled"
PREFER = 'outlook.timezone="UTC", outlook.body-content-type="text"'


def _id(value: str) -> str:
    return quote(value, safe="")


def _utc(value: str) -> datetime:
    """Graph's "2026-12-01T17:00:00.0000000" in UTC, or an ISO time with an offset."""
    text = value.replace("Z", "+00:00")
    if "." in text:
        head, _, tail = text.partition(".")
        offset = ""
        for sign in ("+", "-"):
            if sign in tail:
                offset = sign + tail.split(sign, 1)[1]
        text = head + offset
    moment = datetime.fromisoformat(text)
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def _start(fields_value: str, all_day: bool) -> date | datetime:
    return date.fromisoformat(fields_value[:10]) if all_day else _utc(fields_value)


def to_component(item: dict) -> icalendar.Event | None:
    """One Graph occurrence as a VEVENT, or None for a cancelled one."""
    if item.get("isCancelled"):
        return None
    event = icalendar.Event()
    all_day = bool(item.get("isAllDay"))
    start, end = _utc(item["start"]["dateTime"]), _utc(item["end"]["dateTime"])
    if all_day:
        event.add("DTSTART", start.date())
        event.add("DTEND", max(end.date(), start.date() + timedelta(days=1)))
    else:
        event.add("DTSTART", start)
        event.add("DTEND", max(end, start))

    master = item.get("seriesMasterId")
    if item.get("type") in ("occurrence", "exception") and master:
        event.add("UID", master)
        original = item.get("originalStart")
        recurrence = _utc(original) if original else start
        event.add("RECURRENCE-ID", recurrence.date() if all_day else recurrence)
    else:
        event.add("UID", item.get("iCalUId") or item["id"])
    event.add("SUMMARY", item.get("subject") or "")
    location = (item.get("location") or {}).get("displayName")
    if location:
        event.add("LOCATION", location)
    body = ((item.get("body") or {}).get("content") or "").strip()
    if body:
        event.add("DESCRIPTION", body)
    event.add(REMOTE_ID_PROPERTY, item["id"])
    return event


def events_to_ics(items: list[dict]) -> bytes:
    calendar = icalendar.Calendar()
    calendar.add("VERSION", "2.0")
    calendar.add("PRODID", PRODID)
    for item in items:
        component = to_component(item)
        if component is not None:
            calendar.add_component(component)
    return calendar.to_ical()


def _times(fields_start: str, fields_end: str, all_day: bool, tz: str | None) -> dict:
    if all_day:
        zone = tz or "UTC"
        return {"start": {"dateTime": f"{fields_start[:10]}T00:00:00", "timeZone": zone},
                "end": {"dateTime": f"{fields_end[:10]}T00:00:00", "timeZone": zone}}
    return {"start": {"dateTime": _utc(fields_start).strftime("%Y-%m-%dT%H:%M:%S"), "timeZone": "UTC"},
            "end": {"dateTime": _utc(fields_end).strftime("%Y-%m-%dT%H:%M:%S"), "timeZone": "UTC"}}


def event_body(fields: EventFields, tz: str | None) -> dict:
    return {
        "subject": fields.title,
        "isAllDay": fields.all_day,
        **_times(fields.start, fields.end, fields.all_day, tz),
        "location": {"displayName": fields.location or ""},
        "body": {"contentType": "text", "content": fields.description or ""},
    }


class OutlookProvider(CalendarProvider):
    kind = "microsoft"
    can_write = True

    def __init__(self, client: httpx.AsyncClient, client_id: str | None, tokens: MicrosoftTokens) -> None:
        self.client = client
        self.client_id = client_id or ""
        self.tokens = tokens

    async def _call(self, method: str, url: str, writing: bool = False, **kwargs) -> httpx.Response:
        if not url.startswith("http"):
            url = GRAPH + url
        headers = {"Prefer": PREFER, **kwargs.pop("headers", {})}
        response = None
        for force in (False, True):
            token = await self.tokens.fresh(self.client, self.client_id, force=force)
            try:
                response = await self.client.request(method, url, headers={**headers, "Authorization": f"Bearer {token}"},
                                                     **kwargs)
            except httpx.HTTPError:
                raise ProviderError(UNREACHABLE) from None
            if response.status_code != 401:
                break
        if response.status_code == 401:
            raise ReconnectNeeded("Outlook needs you to sign in again.")
        if response.status_code == 403:
            raise ProviderError("Outlook didn't allow that. The calendar may be read-only.")
        if response.status_code == 404:
            raise ProviderError("This is no longer in Outlook.")
        if response.status_code >= 400:
            raise ProviderError("Outlook didn't accept that change." if writing else "Outlook didn't answer. Try again later.")
        return response

    # ------------------------------------------------------------ reading

    async def calendars(self) -> list[dict]:
        response = await self._call("GET", "/me/calendars",
                                    params={"$select": "id,name,hexColor,canEdit", "$top": "100"})
        try:
            return [{"id": c["id"], "name": c.get("name") or "Calendar", "color": c.get("hexColor") or None,
                     "can_write": bool(c.get("canEdit"))}
                    for c in response.json().get("value", [])]
        except (KeyError, TypeError, ValueError):
            raise ProviderError("Outlook answered in a way openCal does not understand.") from None

    async def fetch(self, source: Source) -> bytes:
        start, end = expansion_window(datetime.now(timezone.utc))
        url = f"/me/calendars/{_id(source.remote_ref)}/calendarView"
        params: dict | None = {
            "startDateTime": start.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "endDateTime": end.strftime("%Y-%m-%dT%H:%M:%SZ"),
            "$select": FIELDS, "$top": str(PAGE),
        }
        items: list[dict] = []
        try:
            while url:
                data = (await self._call("GET", url, params=params)).json()
                items += data.get("value", [])
                url, params = data.get("@odata.nextLink"), None
            return events_to_ics(items)
        except (KeyError, TypeError, ValueError):
            raise ProviderError("Outlook answered in a way openCal does not understand.") from None

    # ------------------------------------------------------------ writing

    async def create_event(self, source: Source, fields: EventFields) -> None:
        await self._call("POST", f"/me/calendars/{_id(source.remote_ref)}/events", writing=True,
                         json=event_body(fields, source.timezone))

    def _target(self, ref: EventRef, scope: Scope) -> tuple[str, bool]:
        """The Graph id to change, and whether it is a whole series."""
        if ref.recurrence_id is not None and scope == "series":
            return ref.uid, True
        if not ref.remote_id:
            raise ProviderError("This event is no longer in Outlook.")
        return ref.remote_id, False

    async def update_event(self, source: Source, ref: EventRef, fields: EventFields, scope: Scope) -> None:
        target, series = self._target(ref, scope)
        body = event_body(fields, source.timezone)
        if series:
            # Move the whole series by as much as this occurrence moved.
            master = (await self._call("GET", f"/me/events/{_id(target)}",
                                       params={"$select": "start,end,isAllDay"})).json()
            if bool(master.get("isAllDay")) != fields.all_day:
                raise NotSupported("Outlook can't switch a repeating event between all day and timed from openCal.")
            shift = _start(fields.start, fields.all_day) - _start(ref.starts_at, ref.all_day)
            length = _start(fields.end, fields.all_day) - _start(fields.start, fields.all_day)
            if fields.all_day:
                first = _utc(master["start"]["dateTime"]).date() + shift
                last = first + length
                body.update(_times(first.isoformat(), last.isoformat(), True, source.timezone))
            else:
                first = _utc(master["start"]["dateTime"]) + shift
                body.update(_times(first.strftime("%Y-%m-%dT%H:%M:%SZ"),
                                   (first + length).strftime("%Y-%m-%dT%H:%M:%SZ"), False, None))
        await self._call("PATCH", f"/me/events/{_id(target)}", writing=True, json=body)

    async def delete_event(self, source: Source, ref: EventRef, scope: Scope) -> None:
        target, _ = self._target(ref, scope)
        await self._call("DELETE", f"/me/events/{_id(target)}", writing=True)
