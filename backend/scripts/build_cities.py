"""Builds backend/opencal/data/cities.tsv from GeoNames, for the town search.

Download these from https://download.geonames.org/export/dump/ into one folder:
  cities15000.zip (unzipped to cities15000.txt), admin1CodesASCII.txt, countryInfo.txt
then run:
  python backend/scripts/build_cities.py <that folder>

GeoNames data is CC BY 4.0. The output has one town per line, biggest first:
  id, name, ascii name (empty when it is the same), region, country, latitude, longitude,
  time zone, population
"""

from __future__ import annotations

import csv
import sys
from pathlib import Path

OUT = Path(__file__).resolve().parents[1] / "opencal" / "data" / "cities.tsv"


def read_rows(path: Path):
    with path.open(encoding="utf-8", newline="") as f:
        for line in f:
            if line.startswith("#") or not line.strip():
                continue
            yield line.rstrip("\n").split("\t")


def main(folder: Path) -> None:
    regions = {r[0]: r[1] for r in read_rows(folder / "admin1CodesASCII.txt")}
    countries = {r[0]: r[4] for r in read_rows(folder / "countryInfo.txt")}
    towns = []
    for r in read_rows(folder / "cities15000.txt"):
        geoname_id, name, ascii_name = r[0], r[1], r[2]
        lat, lon, country, admin1, population, zone = r[4], r[5], r[8], r[10], r[14], r[17]
        if not zone:
            continue  # no time zone means openCal can't use it
        towns.append((
            int(geoname_id),
            name,
            "" if ascii_name == name else ascii_name,
            regions.get(f"{country}.{admin1}", ""),
            countries.get(country, country),
            f"{float(lat):.4f}",
            f"{float(lon):.4f}",
            zone,
            int(population or 0),
        ))
    towns.sort(key=lambda t: (-t[8], t[1]))
    OUT.parent.mkdir(parents=True, exist_ok=True)
    with OUT.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f, delimiter="\t", lineterminator="\n", quoting=csv.QUOTE_NONE, escapechar="\\")
        writer.writerows(towns)
    print(f"{len(towns)} towns -> {OUT}")


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(Path(sys.argv[1]))
