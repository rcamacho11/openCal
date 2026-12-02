"""Proton calendars through a signed-in account. Experimental.

Reading decrypts events into .ics, so sync and parsing are the same as for
share links. Writing follows docs/api.md and diagrams page 8:

- A new event is encrypted to the calendar key and signed with the member's
  address key.
- Editing replaces the event: the new version is created first, then the
  old one deleted, so a failure never loses the event. Editing a whole
  repeating series this way drops its one-off changes.
- Editing or deleting one occurrence of a repeating event is refused for
  now, before anything is sent (see `_whole_series_only`).
"""

from __future__ import annotations

from datetime import date, datetime, timezone
from zoneinfo import ZoneInfo

from ..ics import expansion_window
from ..proton import calendar as cal
from ..proton.api import ProtonApi, ProtonAuthError, Session
from ..proton.crypto import CryptoError
from .base import CalendarProvider, EventFields, EventRef, NotSupported, ProviderError, ReconnectNeeded, Scope, Source


def _parse_time(value: str, all_day: bool, tz: str | None) -> date | datetime:
    if all_day:
        return date.fromisoformat(value[:10])
    moment = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(ZoneInfo(tz)) if tz else moment.astimezone(timezone.utc)


ONE_OCCURRENCE = "Proton calendars can only change the whole series from openCal for now."


def _whole_series_only(ref: EventRef, scope: Scope) -> None:
    """Refuse a change to one occurrence of a repeating event, before anything is sent.

    Proton links a one-off change to its series and encrypts it with the
    series' session key. pysequoia can't reuse a session key, and Proton
    refuses an unlinked one with code 2001 (found in issue #21).
    """
    if ref.recurrence_id is not None and scope == "this":
        raise NotSupported(ONE_OCCURRENCE)


class ProtonAccountProvider(CalendarProvider):
    kind = "proton"
    can_write = True

    def __init__(self, api: ProtonApi, session: Session) -> None:
        self.api = api
        self.session = session

    async def _guard(self, coro):
        try:
            return await coro
        except ProtonAuthError as exc:
            raise ReconnectNeeded(str(exc)) from None
        except CryptoError as exc:
            raise ProviderError(str(exc)) from None
        except (KeyError, TypeError, ValueError):
            raise ProviderError("Proton answered in a way openCal does not understand.") from None

    # ------------------------------------------------------------ reading

    async def calendars(self) -> list[dict]:
        return await self._guard(cal.list_calendars(self.api, self.session))

    async def fetch(self, source: Source) -> bytes:
        return await self._guard(self._fetch(source))

    async def _fetch(self, source: Source) -> bytes:
        access = await cal.calendar_access(self.api, self.session, source.remote_ref)
        start, end = expansion_window(datetime.now(timezone.utc))
        events = await cal.query_events(self.api, self.session, source.remote_ref, start, end)
        return cal.events_to_ics([cal.event_component(e, access) for e in events])

    # ------------------------------------------------------------ writing

    async def create_event(self, source: Source, fields: EventFields) -> None:
        await self._guard(self._create(source, fields))

    async def update_event(self, source: Source, ref: EventRef, fields: EventFields, scope: Scope) -> None:
        _whole_series_only(ref, scope)
        await self._guard(self._update(source, ref, fields, scope))

    async def delete_event(self, source: Source, ref: EventRef, scope: Scope) -> None:
        _whole_series_only(ref, scope)
        await self._guard(self._delete(source, ref, scope))

    def _new(self, source: Source, fields: EventFields, uid: str) -> cal.NewEvent:
        return cal.NewEvent(
            uid=uid,
            start=_parse_time(fields.start, fields.all_day, source.timezone),
            end=_parse_time(fields.end, fields.all_day, source.timezone),
            title=fields.title,
            location=fields.location,
            description=fields.description,
        )

    async def _send(self, access: cal.CalendarAccess, creates: list[cal.NewEvent], deletes: list[str]) -> None:
        operations = [{"Overwrite": 0, "Event": cal.event_payload(n, access)} for n in creates]
        operations += [{"ID": event_id} for event_id in deletes]
        await cal.sync_events(self.api, self.session, access, operations)

    async def _create(self, source: Source, fields: EventFields) -> None:
        access = await cal.calendar_access(self.api, self.session, source.remote_ref)
        await self._send(access, [self._new(source, fields, cal.NewEvent.new_uid())], [])

    async def _series(self, source: Source, access: cal.CalendarAccess, uid: str) -> tuple[dict | None, list[dict]]:
        events = await cal.events_by_uid(self.api, self.session, source.remote_ref, uid)
        main = next((e for e in events if not e.get("RecurrenceID")), None)
        return main, events

    async def _update(self, source: Source, ref: EventRef, fields: EventFields, scope: Scope) -> None:
        access = await cal.calendar_access(self.api, self.session, source.remote_ref)
        main, events = await self._series(source, access, ref.uid)
        repeating = ref.recurrence_id is not None

        new = self._new(source, fields, cal.NewEvent.new_uid())
        if repeating and main is not None:
            old = cal.event_component(main, access)
            new.rrule = old.get("RRULE")
            exdate = old.get("EXDATE")
            new.exdates = exdate if isinstance(exdate, list) else ([exdate] if exdate else [])
            # Move the whole series by as much as this occurrence moved.
            old_start = old.decoded("DTSTART")
            if isinstance(old_start, datetime) == (not fields.all_day):
                shift = new.start - _parse_time(ref.starts_at, ref.all_day, source.timezone)
                length = new.end - new.start
                new.start = old_start + shift
                new.end = new.start + length
        await self._send(access, [new], [e["ID"] for e in events] or ([ref.remote_id] if ref.remote_id else []))

    async def _delete(self, source: Source, ref: EventRef, scope: Scope) -> None:
        access = await cal.calendar_access(self.api, self.session, source.remote_ref)
        main, events = await self._series(source, access, ref.uid)

        ids = [e["ID"] for e in events] or ([ref.remote_id] if ref.remote_id else [])
        if not ids:
            raise ProviderError("This event is no longer in Proton.")
        await self._send(access, [], ids)
