# Testing

## Bugs: test first

When a bug turns up, write a test that shows it before touching the fix.

1. Put the test where the bug lives, in the test file for the module that broke. A parsing bug in `ics.py` goes in `backend/tests/test_ics.py`. A date bug in `lib/dates.js` goes in its Vitest file.
2. Run it and watch it fail. If it passes, the test doesn't show the bug yet.
3. Fix the code until the test passes, then run the whole suite.
4. Keep the test, so the bug can't come back unnoticed. Name it after the requirement it breaks, for example `test_fr11_exdate_skipped`.

A visual bug that a test can't catch is checked against the Figma frame. If the design was wrong, fix it in Figma first and get approval, then fix the code.

## Backend (pytest)

| Area | What we check |
|---|---|
| `ics.py` | Weekly repeats with EXDATE, moved instances, all-day ranges with an exclusive end, floating times, time zones across DST, cancelled events skipped, a missing title becomes "Busy", garbage input raises a parse error |
| `sync.py` | Unchanged data is skipped, changed data replaces events in one transaction, a failure keeps the old events, error text never contains the URL |
| `providers/share_link.py` | With HTTP mocked by respx: success, webcal links, 404, timeouts, the 10 MB limit, and that no error message, chained exception or log line contains the link |
| `providers/file_import.py` | Import, replace, the 10 MB limit, a file that doesn't parse is refused, the saved file has mode `0600` |
| `proton/signin.py` | With recorded, scrubbed responses: SRP proof against known test vectors, 2FA, wrong password, human check requested, refresh, expired session sets `reconnect_needed`, and that no log line, error or stored value contains the password |
| `providers/proton.py` | Calendars listed, events decrypted into .ics that `ics.py` parses, an event encrypted then decrypted comes back the same, API errors become safe messages |
| `writes.py` | Read-only source refused, success syncs the source, failure changes nothing |
| `theme.py` | Before sunrise, daytime and after sunset, the fallback hours with no location, and polar day and night |
| `api.py` | Range limits, validation errors, people and source CRUD, file upload, sign-in states, event writes. One test calls every `/api` route, including error paths, and fails if a share link shows up in any response or log line, or if a new route is left out of the scan |
| `network.py` | With a fake `nmcli`: status with a cable, with Wi-Fi and with neither, scan rows merged by name and turned into bars, `\:` in names, a wrong password gives 401 and deletes the profile, a missing network gives 404, two connects at once give 409, and the password goes only to stdin, never into the arguments, a response or a log line |
| `usb.py` | Files found up to 3 folders deep, hidden folders and links skipped, files over 10 MB marked, ids never hold a path, an unknown id is 404, a file that doesn't parse is 422, import saves a copy and leaves the stick alone |
| `secrets.py` | Encrypt and decrypt round trip, key file permissions |
| `seed.py` | Every demo person has events this week, repeating and all-day events through the API, running again resets, the real data dir is refused, no link is seeded |

Proton tests run against `tests/fake_proton.py`, a fake Proton API that checks the SRP proof with its own maths, decrypts and verifies what openCal sends, and serves events back encrypted with real keys. `tests/fixtures/locked-test-key.asc` is a throwaway key locked with the passphrase `s3cret`, made to test unlocking. A real account is checked by hand with `make check-proton`.

Fixtures are real .ics files with personal data removed, stored in `backend/tests/fixtures/`. A Proton share link sample is added once one can be scrubbed safely. Proton API responses are recorded from a throwaway test account, never a real one, and scrubbed of tokens.

Run with `make test`. To try the API by hand with data in it, run `make seed` then `make dev` (see [backend.md](backend.md#demo-data)).

## Frontend

- Vitest runs from `make test` (or `npm test` in `frontend/`). Test files sit next to the code as `*.test.js`.
- `scripts/tokens.test.js` checks that `tokens.css` matches the colors in `design/figma/foundations.js`.
- Unit tests (Vitest) for `lib/dates.js`: week start, month grid, which events land on which day, and all-day edges.
- Visual check against the Figma exports at 1280 × 800, in both themes, before merging a UI change.

## The SD card image

`make boot-test` boots the newest image in QEMU on the dev machine, the way a family would: power on and wait, with no keyboard and no SSH. It boots twice, from a clean copy each time:

- **No network.** The server and the screen start on their own, the wall makes its own key with mode `0600`, and `GET /api/network` says Wi-Fi is there and nothing is connected, so Connect to Wi-Fi opens.
- **A cable.** The screen starts and the cable is seen, so the Wi-Fi step skips itself.

QEMU can't run the Pi's kernel, so the test adds Debian's arm64 kernel and a simulated Wi-Fi radio to its copy. Everything openCal runs is the image as built. Screenshots from every 10 seconds are in `.build/boot-test/`. It can't show a real Wi-Fi join, the touchscreen or the real boot time, which is what the device checklist below is for. `make image` also fails if the image holds a data dir, a key or a saved network.

## On the device

Before each release, run on a real Pi:

- [ ] Cold boot to the calendar in under 60 seconds
- [ ] Pull the network: the screen keeps events and shows "Offline"
- [ ] Pull the power during a sync: no corruption after reboot
- [ ] Runs for 24 hours with memory below the NFR-1 limit
- [ ] Theme flips at the right sunset time for the set location
- [ ] Sign in to a free Proton test account on the wall, add an event, and see it in Proton's own app
- [ ] Turn the network off while saving: the editor shows a plain message and the calendar is unchanged
- [ ] Flash with no Wi-Fi set: the wall opens Connect to Wi-Fi, a wrong password says so, the right one joins and the clock is set
- [ ] Plug in a cable on a fresh install: the Wi-Fi step skips itself
- [ ] Plug in a USB stick with an exported `.ics` file and import it from the wall
- [ ] Complete Proton's human check by scanning the QR code on the wall with a phone, then Done signs in

## Requirement coverage

Tests name the requirement they cover, for example `test_fr11_exdate_skipped`. Each V1 requirement in [requirements.md](requirements.md) needs at least one test or a device check.
