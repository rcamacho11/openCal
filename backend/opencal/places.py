"""The location: town search on a list that ships with openCal, and Set automatically.

The list is GeoNames cities15000 (CC BY 4.0), built by backend/scripts/build_cities.py. Search
never leaves the device. Set automatically is the one outside call: it asks ipapi.co where the
wall's internet address is, keeps only the nearest town on the list, and stores nothing else
from the answer. The address and the answer are never logged. See docs/backend.md, Location.
"""

from __future__ import annotations

import asyncio
import logging
import math
import unicodedata
from dataclasses import asdict, dataclass
from datetime import date, datetime, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx

from . import db
from .ics import utc_iso
from .network import NetworkService
from .settings import load_settings, save_settings
from .theme import sun_times

CITIES = Path(__file__).parent / "data" / "cities.tsv"
LOOKUP_URL = "https://ipapi.co/json/"
LOOKUP_TIMEOUT_S = 5
# The nearest town must be this close to where the address points, or nothing is picked.
NEAREST_KM = 100
# Set automatically moves the location only when the wall moved this far, so an address that
# jumps between nearby towns never flips the town on the wall.
MOVED_KM = 50
MAX_RESULTS = 8

log = logging.getLogger(__name__)


@dataclass(frozen=True)
class Place:
    id: int
    name: str
    region: str
    country: str
    latitude: float
    longitude: float
    timezone: str
    population: int

    def public(self) -> dict:
        return asdict(self)


class PlaceError(Exception):
    """A location problem. The message is safe to show."""

    def __init__(self, status: int, message: str) -> None:
        super().__init__(message)
        self.status = status


NOT_FOUND = PlaceError(404, "That place isn't on the list")
NOT_LOCATED = PlaceError(502, "Couldn't find your location from the internet. Type your town instead.")


def fold(text: str) -> str:
    """Lowercase with accents taken off, so "sao paulo" finds São Paulo."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    return "".join(c for c in decomposed if not unicodedata.combining(c))


def distance_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great circle distance."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 6371.0 * 2 * math.asin(math.sqrt(min(1.0, a)))


@dataclass(frozen=True)
class _Row:
    place: Place
    names: tuple[str, ...]  # folded name, and the ASCII name when it differs
    where: str  # folded "region country"


class PlaceService:
    def __init__(self, client: httpx.AsyncClient, cities: Path = CITIES) -> None:
        self.client = client
        self.cities = cities
        self._rows: list[_Row] | None = None
        self._by_id: dict[int, Place] = {}

    def _load(self) -> list[_Row]:
        """Reads the list once, on first use. It is sorted biggest town first."""
        if self._rows is None:
            rows = []
            with self.cities.open(encoding="utf-8") as f:
                for line in f:
                    i, name, ascii_name, region, country, lat, lon, zone, pop = line.rstrip("\n").split("\t")
                    place = Place(int(i), name, region, country, float(lat), float(lon), zone, int(pop))
                    names = (fold(name),) + ((fold(ascii_name),) if ascii_name else ())
                    rows.append(_Row(place, names, fold(f"{region} {country}")))
                    self._by_id[place.id] = place
            self._rows = rows
        return self._rows

    def search(self, query: str, limit: int = MAX_RESULTS) -> list[Place]:
        """Towns whose name starts with the query, then towns with a word that does, biggest first.

        Text after a comma narrows by region or country: "portland, maine".
        """
        name_part, _, where_part = fold(query).partition(",")
        name_part, where_part = " ".join(name_part.split()), " ".join(where_part.split())
        if not name_part:
            return []
        starts, words = [], []
        for row in self._load():
            if where_part and not any(w.startswith(where_part) for w in _word_starts(row.where)):
                continue
            if any(n.startswith(name_part) for n in row.names):
                starts.append(row.place)
                if len(starts) >= limit:
                    break
            elif len(words) < limit and any(w.startswith(name_part) for n in row.names for w in _word_starts(n)):
                words.append(row.place)
        return (starts + words)[:limit]

    def get(self, place_id: int) -> Place:
        self._load()
        place = self._by_id.get(place_id)
        if place is None:
            raise NOT_FOUND
        return place

    def nearest(self, latitude: float, longitude: float, max_km: float = NEAREST_KM) -> Place | None:
        best, best_km = None, max_km
        for row in self._load():
            p = row.place
            # A cheap box check first: a degree of latitude is about 111 km.
            if abs(p.latitude - latitude) * 111 > best_km:
                continue
            km = distance_km(latitude, longitude, p.latitude, p.longitude)
            if km <= best_km:
                best, best_km = p, km
        return best

    async def locate(self) -> Place:
        """Asks ipapi.co where the wall's internet address is, then picks the nearest town."""
        try:
            response = await self.client.get(LOOKUP_URL, timeout=LOOKUP_TIMEOUT_S)
            data = response.json() if response.status_code == 200 else {}
            latitude, longitude = float(data["latitude"]), float(data["longitude"])
        except (httpx.HTTPError, ValueError, KeyError, TypeError):
            raise NOT_LOCATED from None
        finally:
            self.client.cookies.clear()  # nothing from one lookup goes with the next
        place = self.nearest(latitude, longitude)
        if place is None:
            raise NOT_LOCATED
        return place

    def details(self, place: Place, today: date | None = None) -> dict:
        """A place with today's sunrise and sunset and its UTC offset, for the picked page."""
        tz = ZoneInfo(place.timezone)
        now = datetime.now(tz)
        sunrise, sunset = sun_times(today or now.date(), place.latitude, place.longitude, tz)
        offset = now.utcoffset()
        return {
            **place.public(),
            "utc_offset_minutes": int(offset.total_seconds() // 60) if offset is not None else 0,
            "sunrise": utc_iso(sunrise),
            "sunset": utc_iso(sunset),
        }


def _word_starts(text: str) -> list[str]:
    """Every point where a word starts: "new york" gives "new york" and "york"."""
    out, start = [], True
    for i, c in enumerate(text):
        if start and c.isalnum():
            out.append(text[i:])
        start = not c.isalnum()
    return out


# ------------------------------------------------------------------ saving

# Set automatically looks again this often, and sooner after a check that didn't work.
CHECK_EVERY_S = 3600
RETRY_S = 300


class LocationService:
    """Saves the location, sets the Pi's time zone to match, and runs Set automatically."""

    def __init__(self, db_path: Path, places: PlaceService, network: NetworkService) -> None:
        self.db_path = db_path
        self.places = places
        self.network = network

    async def save_place(self, place: Place, auto: bool) -> dict:
        """Latitude, longitude, time zone and place together, then the Pi's own time zone."""
        now = utc_iso(datetime.now(timezone.utc))
        with db.connect(self.db_path) as conn:
            settings = load_settings(conn).model_copy(update={
                "latitude": place.latitude,
                "longitude": place.longitude,
                "timezone": place.timezone,
                "place_id": place.id,
                "location_auto": auto,
                "location_checked_at": now if auto else None,
            })
            save_settings(conn, settings)
        # After the save, so the wall keeps the right time zone even when this fails.
        system = await self.network.set_timezone(place.timezone)
        return {"settings": settings, "place": place.public(), "system_timezone": system}

    def save_coordinates(self, latitude: float | None, longitude: float | None) -> dict:
        """Typed latitude and longitude: no town, Set automatically off, the time zone kept."""
        with db.connect(self.db_path) as conn:
            settings = load_settings(conn).model_copy(update={
                "latitude": latitude,
                "longitude": longitude,
                "place_id": None,
                "location_auto": False,
                "location_checked_at": None,
            })
            save_settings(conn, settings)
        return {"settings": settings, "place": None, "system_timezone": False}

    def current(self) -> dict:
        """The saved settings and the saved town, if there is one."""
        with db.connect(self.db_path) as conn:
            settings = load_settings(conn)
        place = None
        if settings.place_id is not None:
            try:
                place = self.places.get(settings.place_id).public()
            except PlaceError:
                pass  # a town dropped from a newer list: the coordinates still work
        return {"settings": settings, "place": place}

    async def automatic(self) -> dict:
        """Set automatically, now: first run, or the switch turned on."""
        return await self.save_place(await self.places.locate(), auto=True)

    async def refresh(self) -> None:
        """With Set automatically on, looks again and moves only when the wall moved over MOVED_KM.

        Raises PlaceError when the lookup doesn't work.
        """
        with db.connect(self.db_path) as conn:
            settings = load_settings(conn)
        if not settings.location_auto:
            return
        place = await self.places.locate()
        if (settings.latitude is None or settings.longitude is None
                or distance_km(settings.latitude, settings.longitude, place.latitude, place.longitude) > MOVED_KM):
            await self.save_place(place, auto=True)
            return
        with db.connect(self.db_path) as conn:
            # Read again: the switch may have been turned off while the lookup ran.
            settings = load_settings(conn)
            if settings.location_auto:
                save_settings(conn, settings.model_copy(
                    update={"location_checked_at": utc_iso(datetime.now(timezone.utc))}))

    async def run_forever(self) -> None:
        """At start up, then every hour while Set automatically is on; sooner after a failure."""
        while True:
            try:
                await self.refresh()
                wait = CHECK_EVERY_S
            except PlaceError:
                wait = RETRY_S  # offline, or ipapi.co didn't answer
            except Exception as exc:
                log.error("Location check failed: %s", type(exc).__name__)
                wait = RETRY_S
            await asyncio.sleep(wait)
