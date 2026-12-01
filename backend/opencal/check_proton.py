"""One-off check of a real Proton sign-in: `make check-proton`.

Signs in (showing Proton's CAPTCHA link and asking for the 2FA code if
needed), lists your calendars, prints
the next 10 events of the one you pick, and can add then delete a test
event. Nothing is saved: the session is signed out at the end. The
password, tokens and keys are never printed or logged.
"""

from __future__ import annotations

import asyncio
import getpass
import sys
from datetime import datetime, timedelta, timezone

import httpx

from .check_link import UPCOMING, _is_upcoming, _line, _local_start
from .ics import CalendarParseError, expansion_window, parse_occurrences
from .proton.api import ProtonApi, ProtonApiError
from .proton.signin import CONNECTED, TWO_FA_REQUIRED, VERIFICATION_REQUIRED, SignIns
from .providers.base import EventFields, EventRef, ProviderError, Source
from .providers.proton import ProtonAccountProvider

HUMAN_CHECK_TRIES = 3


async def run() -> int:
    username = input("Proton username or email: ").strip()
    password = getpass.getpass("Password (hidden): ")
    mailbox = getpass.getpass("Mailbox password, if your account has one (hidden, Enter to skip): ") or None

    async with httpx.AsyncClient(follow_redirects=True) as client:
        api = ProtonApi(client)
        signins = SignIns(api)
        try:
            result = await signins.start(username, password, mailbox)
            del password, mailbox
            for _ in range(HUMAN_CHECK_TRIES):
                if result.state != VERIFICATION_REQUIRED:
                    break
                print("Proton wants to check that a person is signing in. Open this link in a browser and solve the CAPTCHA:")
                print(f"  {result.verify_url}")
                token = input("Then press Enter here (or paste a token, if the page showed one): ").strip()
                result = await signins.submit_verification(result.attempt_id, token or None)
            if result.state == TWO_FA_REQUIRED:
                result = await signins.submit_2fa(result.attempt_id, input("2FA code: "))
        except ProtonApiError as exc:
            print(f"Sign-in failed: {exc}")
            _print_details(exc)
            return 1
        if result.state == VERIFICATION_REQUIRED:
            print("Proton still wants the human check. Run this again to get a fresh link.")
            return 1
        assert result.state == CONNECTED and result.session is not None
        print("Signed in. Keys unlocked.")

        provider = ProtonAccountProvider(api, result.session)
        try:
            calendars = await provider.calendars()
            if not calendars:
                print("This account has no calendars.")
                return 1
            for number, calendar in enumerate(calendars, start=1):
                print(f"  {number}. {calendar['name']}")
            choice = input(f"Which calendar? [1-{len(calendars)}, Enter for 1]: ").strip() or "1"
            calendar = calendars[int(choice) - 1]
            source = Source(0, calendar["id"], None)

            data = await provider.fetch(source)
            now = datetime.now(timezone.utc)
            occurrences = parse_occurrences(data, *expansion_window(now), now.astimezone().tzinfo)
            upcoming = sorted((o for o in occurrences if _is_upcoming(o, now)), key=_local_start)
            print(f"{len(occurrences)} occurrences from 90 days back to 400 days ahead.")
            print(f"Next {min(UPCOMING, len(upcoming))} (local time):")
            for occurrence in upcoming[:UPCOMING]:
                print(_line(occurrence))

            if input("Add and then delete a test event tomorrow to check writing? [y/N]: ").strip().lower() == "y":
                await _write_check(provider, source, now)
        except (ProviderError, CalendarParseError, ValueError, IndexError) as exc:
            print(f"Failed: {exc}")
            _print_details(exc)
            return 1
        finally:
            await signins.logout(result.session)
            print("Signed out. Nothing was saved.")
    return 0


async def _write_check(provider: ProtonAccountProvider, source: Source, now: datetime) -> None:
    start = (now + timedelta(days=1)).replace(hour=12, minute=0, second=0, microsecond=0)
    end = start + timedelta(minutes=30)
    title = "openCal test event (safe to delete)"
    fields = EventFields(title, f"{start:%Y-%m-%dT%H:%M:%SZ}", f"{end:%Y-%m-%dT%H:%M:%SZ}", False)
    await provider.create_event(source, fields)
    occurrences = parse_occurrences(await provider.fetch(source), start - timedelta(hours=1), end + timedelta(hours=1), timezone.utc)
    created = next((o for o in occurrences if o.title == title), None)
    if created is None:
        print("Created, but it didn't come back when reading. Check Proton for the test event.")
        return
    print("Created the test event and read it back. Check Proton's app now if you like.")
    input("Press Enter to delete it: ")
    ref = EventRef(created.uid, created.remote_id, None, created.starts_at, created.ends_at, False)
    await provider.delete_event(source, ref, "series")
    print("Deleted the test event.")


def _print_details(exc: Exception) -> None:
    """For debugging only, in this terminal: which request Proton refused and why."""
    if getattr(exc, "request", None):
        print(f"  Request: {exc.request}")
    if getattr(exc, "proton_message", None):
        print(f"  Proton said: {exc.proton_message}")


def main() -> int:
    try:
        return asyncio.run(run())
    except (KeyboardInterrupt, EOFError):
        print("\nStopped.")
        return 1


if __name__ == "__main__":
    sys.exit(main())
