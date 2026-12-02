# Tech stack

The goals are to run well on a Raspberry Pi, be easy to develop on a Mac or Linux machine, and be easy for others to contribute to.

| Layer | Choice | Why |
|---|---|---|
| Server language | Python 3.11+ | Light on the Pi, no build step, and existing Python work on Proton's private API helps with Proton sign-in. |
| Web framework | FastAPI + Uvicorn | Small, typed with Pydantic, and generates its own API docs. |
| Database | SQLite (stdlib `sqlite3`, WAL mode) | One file, no server, reliable on an SD card or SSD. |
| Calendar parsing | `icalendar` + `recurring-ical-events` | Mature, and handles RRULE, EXDATE and moved instances. We write our own only where they fall short. |
| HTTP client | `httpx` | Async, with timeouts and redirects. |
| Sun times | `astral` | Sunrise and sunset worked out on the device, with no network call. |
| Town list | GeoNames cities15000, in `backend/opencal/data/cities.tsv` | About 34,000 towns with their time zones, so location search works offline. Data by [GeoNames](https://www.geonames.org), CC BY 4.0. Rebuilt with `backend/scripts/build_cities.py`. |
| Location lookup | ipapi.co, only with Set automatically | Finds the nearest town from the wall's internet address. No key needed. See [security.md](security.md). |
| Secrets at rest | `cryptography` (Fernet) | Encrypts tokens and links in SQLite. See [security.md](security.md). |
| Proton sign-in | `bcrypt` + `pysequoia` | SRP password hashing, and OpenPGP for Proton's keys and events. Both Apache-2.0. See [decisions.md](decisions.md). |
| Frontend | Svelte 5 + Vite, plain JavaScript | Compiles to small static files and gives smooth touch and animation on a Pi. Node is needed only on the dev machine. |
| Kiosk | Chromium under `cage` (Wayland) | Full screen with no desktop, and restarts on crash. |
| OS | Raspberry Pi OS Lite (64-bit) | Official, stable, and headless by default. |
| Process manager | systemd | Already on the Pi, and handles restarts and logs. |
| Tests | pytest; Vitest later for UI logic | Simple and standard. |
| Design | Figma, built by script through the Claude Script Runner | Repeatable and versioned in `design/figma/`. |
| Diagrams | draw.io | Open XML format, and diffs in git. |
| Packaging | Plain venv + systemd. Docker image optional. | Docker is heavy on a Pi, so it is never required. |

## Ruled out

- **Go.** The owner chose not to use it.
- **TypeScript on the server.** It doubles the memory use of Python on a Pi, and there is nothing to build Proton writes on.
- **ESP32.** Too small for a touch UI, TLS and recurrence parsing. It could drive a separate e-ink display later.
- **PWA, for now.** Not needed for version 1.
- **Electron or native apps.** A browser in kiosk mode does the same job with less to maintain.

## Versions

Pin exact versions in `backend/pyproject.toml` and `frontend/package-lock.json` once the first release is cut. Use only libraries that are at least two weeks old.
