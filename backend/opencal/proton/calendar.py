"""Proton calendars: unlock the keys, read events into iCalendar, and build new events.

Proton splits each event into cards. Shared cards hold what every member
sees (times, repeats, title), calendar cards hold per-calendar details
(status). Signed cards are plain iCalendar text with a detached signature.
Encrypted cards are an OpenPGP data packet whose session key is in the
event's key packet.
"""

from __future__ import annotations

import uuid
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone

import icalendar

from ..ics import REMOTE_ID_PROPERTY
from .api import ProtonApi, ProtonApiError, Session
from .crypto import CryptoError, Key, decrypt_armored_text, decrypt_card, encrypt_card, sign_detached

CLEAR, ENCRYPTED, SIGNED, ENCRYPTED_AND_SIGNED = 0, 1, 2, 3
PRIMARY_KEY_FLAG = 2
PAGE_SIZE = 100
# Proton's event queries: timed and all-day events inside the window, and
# those that start before it (needed for repeating events).
EVENT_QUERY_TYPES = (0, 1, 2, 3)
INSIDE_WINDOW_TYPES = (0, 2)  # part-day and full-day events that start inside the window
# How much one events query asks for: about Proton's month view (6 weeks).
QUERY_WINDOW = timedelta(days=42)
PRODID = "-//openCal//openCal//EN"

# Which properties go in which card. This follows Proton's web client.
SHARED_SIGNED = ("UID", "DTSTAMP", "DTSTART", "DTEND", "RECURRENCE-ID", "RRULE", "EXDATE", "ORGANIZER", "SEQUENCE")
SHARED_ENCRYPTED = ("UID", "DTSTAMP", "CREATED", "DESCRIPTION", "SUMMARY", "LOCATION")
CALENDAR_SIGNED = ("UID", "DTSTAMP", "STATUS", "TRANSP")


class ProtonDataError(CryptoError):
    pass


@dataclass
class CalendarAccess:
    calendar_id: str
    member_id: str
    keys: list[Key]
    primary: Key
    address_keys: list[Key]  # the member's address keys; the first one signs


async def user_keys(api: ProtonApi, session: Session) -> list[Key]:
    user = (await api.call("GET", "core/v4/users", session=session))["User"]
    keys = []
    for key in user.get("Keys", []):
        passphrase = session.key_passphrases.get(key["ID"])
        if passphrase is None:
            continue
        try:
            keys.append(Key(key["PrivateKey"], passphrase))
        except CryptoError:
            continue
    if not keys:
        raise ProtonDataError("Your Proton keys could not be unlocked. Sign in again.")
    return keys


async def address_keys(api: ProtonApi, session: Session, users: list[Key]) -> dict[str, list[Key]]:
    addresses = (await api.call("GET", "core/v4/addresses", session=session)).get("Addresses", [])
    found: dict[str, list[Key]] = {}
    for address in addresses:
        keys = []
        for key in sorted(address.get("Keys", []), key=lambda k: not k.get("Primary")):
            try:
                if key.get("Token"):
                    passphrase = decrypt_armored_text(key["Token"], users)
                else:  # older accounts: address keys share the user key passphrase
                    passphrase = next(iter(session.key_passphrases.values()))
                keys.append(Key(key["PrivateKey"], passphrase))
            except CryptoError:
                continue
        if keys:
            found[address["ID"]] = keys
    return found


async def list_calendars(api: ProtonApi, session: Session) -> list[dict]:
    calendars = (await api.call("GET", "calendar/v1", session=session)).get("Calendars", [])
    result = []
    for calendar in calendars:
        member = (calendar.get("Members") or [{}])[0]
        name = member.get("Name") or calendar.get("Name") or "Proton calendar"
        result.append({"id": calendar["ID"], "name": name, "color": member.get("Color") or calendar.get("Color")})
    return result


async def calendar_access(api: ProtonApi, session: Session, calendar_id: str) -> CalendarAccess:
    users = await user_keys(api, session)
    addresses = await address_keys(api, session, users)
    boot = await api.call("GET", f"calendar/v1/{calendar_id}/bootstrap", session=session)
    member = next((m for m in boot.get("Members", []) if m.get("AddressID") in addresses), None)
    if member is None:
        raise ProtonDataError("openCal could not find your membership in this Proton calendar.")
    member_keys = addresses[member["AddressID"]]
    wrapped = next(
        (p for p in boot["Passphrase"]["MemberPassphrases"] if p["MemberID"] == member["ID"]), None
    )
    if wrapped is None:
        raise ProtonDataError("This Proton calendar's key could not be found.")
    passphrase = decrypt_armored_text(wrapped["Passphrase"], member_keys)
    keys, primary = [], None
    for key in boot.get("Keys", []):
        try:
            unlocked = Key(key["PrivateKey"], passphrase)
        except CryptoError:
            continue
        keys.append(unlocked)
        if key.get("Flags", 0) & PRIMARY_KEY_FLAG:
            primary = unlocked
    primary = primary or (keys[0] if keys else None)
    if primary is None:
        raise ProtonDataError("This Proton calendar's key could not be unlocked.")
    return CalendarAccess(calendar_id, member["ID"], keys, primary, member_keys)


async def query_events(api: ProtonApi, session: Session, calendar_id: str, start: datetime, end: datetime) -> list[dict]:
    """Every event in [start, end), asked for one view at a time like Proton's web client.

    Proton refuses (code 2000) a range much longer than its month view. Events
    that start before a window only need asking for on the first one: anything
    starting later is found by an earlier window's "inside" query.
    """
    seen: dict[str, dict] = {}
    window_start, first = start, True
    while window_start < end:
        window_end = min(window_start + QUERY_WINDOW, end)
        for query_type in EVENT_QUERY_TYPES if first else INSIDE_WINDOW_TYPES:
            page = 0
            while True:
                body = await api.call(
                    "GET",
                    f"calendar/v1/{calendar_id}/events",
                    params={
                        "Start": max(0, int(window_start.timestamp())),
                        "End": max(0, int(window_end.timestamp())),
                        "Timezone": "UTC",
                        "Type": query_type,
                        "PageSize": PAGE_SIZE,
                        "Page": page,
                        "MetaDataOnly": 0,
                    },
                    session=session,
                )
                events = body.get("Events", [])
                for event in events:
                    seen[event["ID"]] = event
                if body.get("More") != 1:
                    break
                page += 1
        window_start, first = window_end, False
    return list(seen.values())


async def events_by_uid(api: ProtonApi, session: Session, calendar_id: str, uid: str) -> list[dict]:
    body = await api.call(
        "GET", f"calendar/v1/{calendar_id}/events", params={"UID": uid, "Page": 0, "PageSize": PAGE_SIZE}, session=session
    )
    return body.get("Events", [])


def _card_text(card: dict, key_packet: str | None, keys: list[Key]) -> str | None:
    if card.get("Type") in (CLEAR, SIGNED):
        return card.get("Data")
    if not key_packet:
        return None
    return decrypt_card(key_packet, card["Data"], keys)


def event_component(event: dict, access: CalendarAccess, addresses: dict[str, list[Key]] | None = None) -> icalendar.Event:
    """Merge an event's cards into one VEVENT, tagged with Proton's event id."""
    shared_keys = access.keys
    shared_packet = event.get("SharedKeyPacket")
    if not shared_packet and event.get("AddressKeyPacket") and addresses:
        shared_packet = event["AddressKeyPacket"]
        shared_keys = addresses.get(event.get("AddressID"), [])
    cards = [(c, shared_packet, shared_keys) for c in event.get("SharedEvents") or []]
    calendar_packet = event.get("CalendarKeyPacket") or shared_packet
    cards += [(c, calendar_packet, access.keys) for c in event.get("CalendarEvents") or []]

    merged = icalendar.Event()
    for card, packet, keys in cards:
        try:
            text = _card_text(card, packet, keys)
        except CryptoError:
            continue
        if not text:
            continue
        try:
            part = icalendar.Calendar.from_ical(text)
        except Exception:
            continue
        for component in part.walk("VEVENT"):
            for name, value in component.property_items(recursive=False):
                if name in ("BEGIN", "END") or name in merged:
                    continue
                merged.add(name, value, encode=False)
    merged.add(REMOTE_ID_PROPERTY, event["ID"])
    return merged


def events_to_ics(components: list[icalendar.Event]) -> bytes:
    calendar = icalendar.Calendar()
    calendar.add("VERSION", "2.0")
    calendar.add("PRODID", PRODID)
    for component in components:
        if "UID" in component and "DTSTART" in component:
            calendar.add_component(component)
    return calendar.to_ical()


# ---------------------------------------------------------------- writing

def _part(props: list[tuple[str, object, dict | None]]) -> str:
    calendar = icalendar.Calendar()
    calendar.add("VERSION", "2.0")
    calendar.add("PRODID", PRODID)
    event = icalendar.Event()
    for name, value, params in props:
        event.add(name, value, parameters=params)
    calendar.add_component(event)
    return calendar.to_ical().decode()


@dataclass
class NewEvent:
    """One Proton event to create, before encryption."""

    uid: str
    start: date | datetime
    end: date | datetime
    title: str
    location: str | None = None
    description: str | None = None
    rrule: object | None = None
    exdates: list | None = None
    recurrence_id: date | datetime | None = None
    cancelled: bool = False

    @staticmethod
    def new_uid() -> str:
        return f"{uuid.uuid4()}@opencal"


def event_payload(new: NewEvent, access: CalendarAccess) -> dict:
    stamp = datetime.now(timezone.utc).replace(microsecond=0)
    signed: list = [("UID", new.uid, None), ("DTSTAMP", stamp, None), ("DTSTART", new.start, None), ("DTEND", new.end, None)]
    if new.recurrence_id is not None:
        signed.append(("RECURRENCE-ID", new.recurrence_id, None))
    if new.rrule is not None:
        signed.append(("RRULE", new.rrule, None))
    for exdate in new.exdates or []:
        signed.append(("EXDATE", exdate, None))
    signed.append(("SEQUENCE", 0, None))

    encrypted: list = [("UID", new.uid, None), ("DTSTAMP", stamp, None), ("CREATED", stamp, None), ("SUMMARY", new.title, None)]
    if new.location:
        encrypted.append(("LOCATION", new.location, None))
    if new.description:
        encrypted.append(("DESCRIPTION", new.description, None))

    calendar_signed = [
        ("UID", new.uid, None),
        ("DTSTAMP", stamp, None),
        ("STATUS", "CANCELLED" if new.cancelled else "CONFIRMED", None),
        ("TRANSP", "OPAQUE", None),
    ]

    signer = access.address_keys[0]
    shared_signed_text = _part(signed)
    shared_encrypted_text = _part(encrypted)
    calendar_signed_text = _part(calendar_signed)
    key_packet, data = encrypt_card(shared_encrypted_text, access.primary.cert)
    return {
        "Permissions": 1,
        "IsOrganizer": 1,
        "SharedKeyPacket": key_packet,
        "SharedEventContent": [
            {"Type": SIGNED, "Data": shared_signed_text, "Signature": sign_detached(shared_signed_text, signer)},
            {"Type": ENCRYPTED_AND_SIGNED, "Data": data, "Signature": sign_detached(shared_encrypted_text, signer)},
        ],
        "CalendarEventContent": [
            {"Type": SIGNED, "Data": calendar_signed_text, "Signature": sign_detached(calendar_signed_text, signer)},
        ],
        "Notifications": None,
    }


async def sync_events(api: ProtonApi, session: Session, access: CalendarAccess, operations: list[dict]) -> list[dict]:
    """Send creates ({"Overwrite": 0, "Event": ...}) and deletes ({"ID": ...}) in one call."""
    body = await api.call(
        "PUT",
        f"calendar/v1/{access.calendar_id}/events/sync",
        json_body={"MemberID": access.member_id, "Events": operations},
        session=session,
    )
    responses = body.get("Responses", [])
    for item in responses:
        code = (item.get("Response") or {}).get("Code")
        if code != 1000:
            raise ProtonApiError(f"Proton did not save the change (code {code}).", code)
    return responses
