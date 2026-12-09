# Decisions

Newest first. Each entry gives the date, the decision and the reason. Add an entry when a choice would surprise a new contributor.

### 2026-12-02: Outlook is added by its share link on screen
Signing in to Outlook needs openCal registered as an app with Microsoft, and every person running openCal would need that id set. That is too much for a family, so tapping Outlook shows how to publish a calendar at outlook.com and copy its ICS link, the same as Google. Outlook calendars are read-only on the wall. The device code sign-in stays in the backend, tested, for when openCal has its own Microsoft app id. A pasted Outlook `calendar.html` link becomes `calendar.ics`, since both sit at the same address.

### 2026-12-02: Google stays a share link; Outlook and iCloud sign in
Google's device code sign-in only allows email, profile, Drive and YouTube scopes, never calendars. Its other sign-ins need Google's page in a browser, and that page sends `X-Frame-Options: DENY`, so it can't show inside openCal, and a separate window or a laptop is too much for a family at the wall. So Google is a share link only and read-only, and tapping Google on the sign-in list explains how to get the link. This replaces the Google part of "Sign-in screens designed for Google, Outlook and iCloud" and "Sign-in checks are solved on the wall" below. Outlook uses Microsoft's device code flow and asks once for `Calendars.ReadWrite`, so turning on writing later needs no second sign-in. iCloud uses an app-specific password over CalDAV.

### 2026-12-02: Search runs on the server, over stored events
The screen only loads the dates it shows, so search needs the server. The server already holds every occurrence from 90 days back to 400 days ahead, so search reads those and never calls Proton, which keeps it fast and working offline. Days, dates and times are read on the server in the household's time zone, so "friday" means the same day as the calendar. A date with no year goes to the nearest one, so "nov 3" in December is last month and "feb 1" is next year. Dates are month first ("12/24"). There is no video call field in calendar data, so a video call is a Zoom, Meet, Teams or similar link in the place or notes. Picking a result keeps the view in use rather than switching to the day view.

### 2026-12-02: One keyboard for every text field
The keyboard is mounted once and follows the focus, so any field gets it without extra code, and the existing `bind:value` fields keep working because each key sends a normal `input` event.

### 2026-12-01: When the header calls a sync late, and where errors come from
A sync is late after three missed checks, and never sooner than 15 minutes, so the warning follows the check interval in settings instead of a fixed time. `/api/status` says nothing about failed calendars, so the screen also reads `/api/sources` after each status poll and names the calendar whose last sync failed. The offline words follow `ui-ux.md` and the offline screen ("Offline. Showing events from 9:12 AM") rather than the shorter "Offline" on the sync states board.

### 2026-12-01: Calendar files come from a USB stick
The wall has no file browser that works by touch, and managing it from a phone needs LAN admin, which comes in version 2. So a calendar file is imported from a USB stick plugged into the device: openCal lists the calendar files it finds and copies the one you tap. It never writes to the stick. This needs a backend endpoint to list the files on the stick and import one, which is not in `api.md` yet.

### 2026-12-01: Sign-in checks are solved on the wall
When a service asks for a CAPTCHA or any other check, its own page opens in a window on the device, so nobody needs a phone. The window shows the service's domain, and openCal only displays the page: it never fills it in, reads it or solves it. A QR code for a phone stays as a fallback. Google's sign-in uses the same window.

### 2026-12-01: Sign-in screens designed for Google, Outlook and iCloud
The sign-in flow starts by picking a service, so other calendars can be added without a redesign. Version 1 builds only Proton, and the others show "Coming later". Each service signs in its own way. Google opens its own sign-in page on the screen, because its device code sign-in doesn't allow calendar access. Outlook shows a code to type on a phone. iCloud takes an app-specific password, kept encrypted. All of them end on the same step for choosing calendars.

### 2026-12-01: bcrypt and pysequoia for Proton sign-in
SRP needs bcrypt, and Proton's keys and events need OpenPGP. `bcrypt` and `pysequoia` (Sequoia PGP) are both Apache-2.0, have wheels for macOS and 64-bit Linux on ARM, and handle Proton's Curve25519 keys. pysequoia has no session-key API, so a Proton edit creates the new event and then deletes the old one instead of updating it in place. openCal sends `x-pm-appversion: Other` rather than pretending to be one of Proton's apps; `OPENCAL_PROTON_APPVERSION` changes it if Proton refuses.

### 2026-12-01: Proton sign-in and .ics file import move into version 1
Proton only lets paid plans share a calendar by link, so a free Proton user would see nothing in version 1. Version 1 now also takes an exported `.ics` file, which is free but a snapshot, and signs in to Proton through its private API for live reading and writing. Sign-in stays opt-in and fails safe: if Proton changes its API, share links and imported files keep working. This replaces "Version 1 is read-only through share links" below.

### 2026-12-01: The name is written openCal
Paths and packages stay lowercase (`opencal`).

### 2026-12-01: Figma through a local script bridge
The design is built by scripts in `design/figma/` through the owner's local bridge, not a paid Figma connector. Diagrams stay in draw.io.

### 2026-12-01: Dark colors in a second variable collection
The Figma plan allows one variable mode, so dark values live in `openCal dark` under the same names as `openCal`.

### 2026-12-01: People own colors; calendars belong to people
This lets several accounts per person, and shared family calendars, show as one color. It follows how family wall calendars work.

### 2026-12-01: Version 1 is read-only through share links (replaced)
Proton has no public API or CalDAV. Share links are supported and safe. Writing comes in V2 through Proton's private API, as an opt-in that fails safe.

### 2026-12-01: Python + FastAPI, Svelte, SQLite
Light on a Pi, easy to develop on a Mac, and Python has prior work on Proton writes. Go was ruled out by the owner. TypeScript on the server was ruled out for memory use and a lack of Proton libraries.

### 2026-12-01: Raspberry Pi 4/5 with Chromium kiosk under cage
ESP32 is too small for this UI. A web app in a kiosk browser avoids building native apps for each platform.

### 2026-12-01: Docker optional, no PWA for V1
Docker is heavy on a Pi. A PWA isn't needed while the wall device is the only screen.

### 2026-12-01: Design first
No code for a new feature until its design is approved: the Figma screen for UI, the draw.io diagrams (ERD, UML, DFD, general flow) for everything else.

### 2026-12-01: Test first for bugs
Every bug gets a failing test before the fix, placed with the code that broke. The test stays so the bug can't return.

### 2026-12-01: Avoid overused AI design patterns
Patterns like sparkle icons, cream backgrounds, eyebrows and fade-in sections are allowed once or twice on purpose, never by habit. The list is in ui-ux.md and on the Figma page.

### 2026-12-01: Remove the prototype calendar routes with the old schema
The prototype's `/api/calendars`, `/api/events`, sync storage and `python -m opencal.demo` used the single `calendars` table. Porting them would mean storing share links before encryption exists (step 2), so they were removed in step 1 and come back on the new tables in steps 5 to 7.

### 2026-12-01: Complete Proton's human check on Proton's page
Proton asks openCal for a CAPTCHA on most sign-ins, and signing in through a browser first didn't clear it. openCal shows Proton's link, the person solves it there, and openCal retries with Proton's token. openCal never solves or bypasses the check. The password stays in memory for the same 5 minute limit as 2FA, counted from the first attempt.

### 2026-12-01: Log unexpected sync errors without their message
Sync used `log.exception`, which printed the error's message, and an error from a library can quote the share link. Unexpected errors are now logged with their type and stack frames only. That is enough to find the bug without risking a secret in the journal.

### 2026-12-01: Theme button in the header, full switch in settings
The header has one round theme button. The Auto, Light and Dark switch would crowd the header next to the view switch, so it lives in display settings. The people bar shows initials in each person's color, as the person bubble symbol does.

### 2026-12-01: The demo calendar comes back as a seed command
`python -m opencal.demo` was removed in step 1. It is back as `make seed` (`python -m opencal.seed`), built on the new tables: four demo people, each with their own imported .ics file, synced like a real upload. It only resets a dev data dir (`.data/` by default) and refuses the real one, so a stray run can't wipe a household's calendars.

### 2026-12-01: Proton calendars change whole series only, for now
Checking against a real account (issue #21) showed Proton refuses openCal's one-off changes to a repeating event with code 2001: Proton wants them linked to the series and encrypted with its session key, which pysequoia can't reuse. Rewriting the series instead would unlink the change and lose other one-off changes. openCal refuses these changes plainly, before anything is sent, until proper support gets its own design.

### 2026-12-01: Event ids are never reused
Each sync replaces a source's events, and SQLite reused the freed ids, so an id the screen still held could name a different event and a delete could hit the wrong one. The event table now uses AUTOINCREMENT (migration 003), so an old id finds nothing instead.

### 2026-12-01: Month cells show two lines and a smaller date
A month cell is about 88 px tall. At the 22 px day number size it fits one event, so month cells use 18 px dates and show two events. A busier day puts "+N more" beside the date rather than in a third line. Days from the months before and after have no cell fill, a muted date and events at 60% opacity.

### 2026-12-01: Event details is a bottom sheet over a dimmed screen
Tapping an event opens a 720 px sheet from the bottom, in `theme/surface` with a 1 px line. The screen behind is covered by `theme/background` at 60%, which dims it in both themes without a new token or a shadow. The sheet lists time, repeating, place, notes and the calendar with its source chip, each with a muted icon. Writable calendars get Edit and Delete at the bottom. Read-only calendars show a lock and "Read only" there instead, so the layout stays the same. Three icons were added for it: edit, repeat and notes.

### 2026-12-01: Settings has two tabs, and calendars open in a sheet
Settings opens from the gear in the header, with People and calendars and Display as tabs under one top bar that also holds Sync now. People sit on the left and the chosen person's calendars on the right, each with its source chip, sync status and an on and off switch. Tapping a calendar or Edit person opens a bottom sheet over the dimmed screen, like event details. People are reordered with Move left and Move right rather than dragging, so each action stays one tap. A saved share link is never shown again: its sheet only offers Replace link. The check interval offers 1, 5, 15, 30 and 60 minutes, though the backend accepts any value from 1 to 1440.

### 2026-12-01: Screens stay on one page, in sections, so the prototype works
Figma prototype links can't cross pages, so the screens stay on one `openCal / Screens` page, split into a section per flow and laid out left to right in the order a person meets them. Frames are named `<Flow> / <n> <what>, <light or dark>`. Scripts delete and rebuild their frames, which gives them new ids, so links can't be set by hand. Instead every script ends with `organize()` in `lib.js`, which places the frames and rebuilds every link from one table. `week.js` now uses `lib.js` too, which brings its header icons to 24 px like the other main screens.

### 2026-12-01: Theme tokens are generated from the Figma script
The colors live in one place, `design/figma/foundations.js`, which creates the Figma variables. `frontend/scripts/tokens.js` reads the same values and writes `tokens.css`, and a Vitest test fails if the two drift apart. Nunito comes from the `@fontsource/nunito` package so Vite bundles it and the Pi never needs the internet for fonts.

### 2026-12-01: Frontend installs need npm 11
npm 10.9.2 crashes with "Cannot read properties of null (reading 'edgesOut')" while resolving Vitest's optional peer packages, for every Vitest version from 4.1 on. npm 11 installs the same packages cleanly. `package.json` asks for npm 11 or newer, and `make setup` falls back to `npx npm@11` on older npm. The Pi only runs the built files, so this only affects dev machines.

### 2026-12-01: Day view gives unassigned events their own column
The day by person view has a column per person, so events whose calendar isn't assigned to anyone had nowhere to go. They get an "Unassigned" column at the end, in slate, only on days that have such events, so the day view shows the same events as the week view. Month stays in the view switch but greyed out until step 19 builds it.

### 2026-12-01: The day grid grows upward for early events
The Figma day view runs from 7 AM to 8 PM. An event before 7 AM moves the grid's first hour back to the hour it starts, so nothing is hidden, and the hours get shorter to fit. Events from 8 PM on keep the chip at the bottom from the design. Short events are drawn at least 30 px tall so their one line fits, and that drawn length counts when setting events side by side, so they never cover each other.

### 2026-12-01: Event details say "Repeats" without the rule
The Figma sheet says "Repeats every Tuesday and Wednesday", but `GET /api/events` only sends `repeating` as true or false. For now the sheet shows the repeat icon and "Repeats". Wording the rule needs the backend to send it, which is a data change that gets designed in the diagrams first, so it is left for its own issue.

### 2026-12-01: Settings save each change at once
The settings design has no Save button, so every switch, color, person and move is sent as soon as it is tapped, and a typed name saves when the field loses focus or the sheet closes. A failed save keeps the sheet open with plain words. This matches how a wall is used: someone changes one thing and walks away.

### 2026-12-01: The theme button goes round Auto, Light and Dark
The header's one theme button now changes the theme instead of opening settings: each tap moves to the next mode and saves it, and its icon shows the mode in use. The full switch stays in display settings.

### 2026-12-01: Idle closes settings too
After 2 minutes with no touch the wall goes back to today and also leaves settings, so a half done change never sits on the family's screen. It returns once and then waits for the next touch, so the views aren't redrawn every 2 minutes all night.

### 2026-12-01: First run shows sign in and import before they work
First run is designed with three ways in, but Proton sign-in and file import on the wall come in step 21b. Until then those two show at 40% and do nothing, and Paste a share link works. Add person adds "New person" in an unused color and opens its sheet, since there is no separate design for adding a person.

### 2026-12-02: Wi-Fi is set up through NetworkManager, with the password on stdin
Raspberry Pi OS uses NetworkManager, so openCal joins Wi-Fi with `nmcli` instead of writing config files. The service user gets only the NetworkManager rights it needs through one polkit rule, not root. The password goes to `nmcli --ask` on stdin, because a password in the command line can be read by any user from the process list. NetworkManager keeps it, root only, so the wall can join again after a power cut. This is the one place a password is kept on the device, and it is kept by the system, not by openCal.

### 2026-12-02: Connect to Wi-Fi shows only on first run
The Wi-Fi step opens before anything else only when the wall has no calendars and no network. A wall that already has calendars and loses Wi-Fi (the router is down) keeps showing its events with "Offline", since taking them off the screen would be worse. Wi-Fi can be changed any time in Settings, Device.

### 2026-12-02: Calendar files come from a USB stick
The design imports a file from a USB stick, because a kiosk has no file picker a finger can use. Sticks are mounted read-only by a udev rule, and the backend lists their `.ics` files. The screen only sends an opaque id that the backend made, so no path from the browser is ever opened. `POST /api/sources/import` with the file in the body stays for scripts and the tunnel in deployment.md.

### 2026-12-02: The human check is solved on a phone, never in a frame
Proton's check page won't load inside another site: `verify.proton.me` refuses to be framed, and the captcha it loads only allows `verify.proton.me` to frame it. So the wall shows a QR code of the check link and the person solves it on a phone, then taps Done. Off the kiosk (a laptop through the SSH tunnel, or a dev machine) Solve it here opens Proton's page in its own window, with no opener so the page can't reach openCal. The kiosk starts at `/?kiosk` and offers only the phone, since a second window can't be left by touch. The code is drawn on the device with `qrcode-generator` (MIT, no dependencies), so the link, which holds the check token, never goes to an outside service.

### 2026-12-02: Parts of the setup design wait for their own issues
Issue #69 covers Wi-Fi, USB import and Proton sign-in. The setup boards also show setting the date, time and time zone by hand, "Add events yourself" with no calendar, and Google, Outlook and iCloud sign-in. Those need new backend work (the system clock and time zone, a local calendar, OAuth in V4), so they get their own issues. Until then the other services show at 40% on the service list, and the Device tab shows the date and time without a Change button.

### 2026-12-02: Choose calendars doesn't count events
The pick calendars design says "36 events coming up" under each Proton calendar. Counting means downloading and decrypting every calendar before one is picked, which is slow on a Pi, so the row shows the calendar's color and name. The count shows in the calendar's sheet once it syncs.

### 2026-12-02: New events start from a tap on an empty day
The main screen has no Add button yet, so a tap on the empty part of a day in week view opens a new event on that day, as in the Figma flow. It does nothing when no calendar is writable. A change can't move an event to another calendar, because `PATCH /api/events` has no `source_id`, so when editing the other calendars show at 40%. The events API says only that an event repeats, not how, so the editor says "Repeats" and to use the service to change the rule, instead of "Repeats every Tuesday and Wednesday" from the design.

### 2026-12-02: A + button adds events
New events start from a round + button at the bottom right of the main views, which grows into the editor. It shows only when a calendar has editing turned on, so a wall with only share links has no button that does nothing. It floats over the last day, so on a busy day it can cover the bottom of the last event. The tap on an empty day in week view stays as a second way in.

### 2026-12-02: Location is set automatically, or by town
Issue #65 asks for the location on first run, after Wi-Fi, as well as in Settings, Device. A place fills in latitude, longitude and time zone together, and also sets the Pi's own time zone so the system clock agrees. The service user may change the system time zone and nothing else, through one polkit rule. If that fails, openCal's own time zone setting still drives the clock and events.

Online, first run finds the place by itself and turns on Set automatically. openCal sends the wall's internet address to ipapi.co, keeps only the nearest town from its own list, and stores nothing else from the answer. With the switch on it checks again at start up, then every hour, and 5 minutes after a check that didn't work, so a wall that was offline catches up soon after it comes back. It moves the location only when the wall has moved more than 50 km, so a jumpy address never flips the town. Picking a town or typing latitude and longitude turns the switch off. This is the one outside call for location, and it is named on the screen.

Offline, or when the lookup fails, the town search works from GeoNames cities15000 (about 34,000 towns, CC BY 4.0), shipped with openCal. Typing latitude and longitude stays for a place that isn't on the list, and keeps the time zone as it was. The sequence is page 14 of `diagrams/opencal.drawio`.

### 2026-12-02: The Pi runs releases from /opt with two users
Issue #74 asks for a boot service, rollback and an image a family can flash. Releases live in `/opt/opencal/releases/`, each with its own venv, and `current` and `previous` are links, so a rollback is one switch with nothing to reinstall. Data lives in `/var/lib/opencal`, outside every release and outside the image, so each wall makes its own key on first start. The server runs as `opencal` and the kiosk as `opencal-kiosk`, so the browser can't read the key or the database. A deploy backs up the database before switching and switches back by itself if the new release doesn't answer within 30 seconds. The image is built with `pi-gen` from the same `install.sh`, with SSH off and the default user locked, since it has to work with no laptop. This moves releases from `~/opencal/releases/` in the first plan. The flows are pages 15 to 17 of `diagrams/opencal.drawio`.

### 2026-12-02: Installing needs no network
The installer carries everything it needs, and Wi-Fi is set up in the app afterwards. `make bundle` packs the release with arm64 Python wheels and the `.deb` packages for `python3-venv`, cage and Chromium as a local apt repository. `install.sh` reads only those, for the image and for `make deploy` alike, so it never depends on the Pi being online. Building the bundle needs Docker on the dev machine, never on the Pi. The bundle is tied to one Raspberry Pi OS release (bookworm), and `install.sh` checks the architecture and Python version before changing anything.

### 2026-12-04: docs/ is published as the GitHub wiki
The wiki is easier to browse than a folder of files, but two copies drift. So `docs/` stays the only source and `scripts/sync-wiki.py` (`make wiki`) writes it into a clone of the wiki: one page per doc, a Diagrams page with the PNG exports, and Home, sidebar and footer, with links rewritten to wiki pages. Pages say where their source is, and nobody edits the wiki by hand. This follows the same setup as GenXRace and Tisk.

### 2026-12-07: The SD card installer is Tauri and Rust
Issue #79 asks for an installer for Mac, Windows and Linux that also sets up Wi-Fi and calendars. It is a Tauri app with a Rust core in `installer/`, for the installer only. Tauri shows the wall's own Svelte screens, so nothing is designed twice, and builds a small app for each computer. Writing raw disks, reading them back and changing a FAT partition without mounting it are safest in Rust, and the core is tested without a window or a card. The server stays Python, and "No Go" still holds. The part that needs admin rights is a separate small program, the card writer, started with each computer's own admin prompt, so the window never runs as admin.

### 2026-12-07: Sign-ins in the installer use the openCal server itself
The calendar screens in the installer are the wall's, and so is the code behind them: the installer starts the openCal server in setup mode on `127.0.0.1`, with a random port, a temporary data folder and a one-time token. Proton, Outlook and iCloud sign-in work exactly as on the wall, and only the installer's core can read the result, through `GET /api/setup/export`. The installer bundles the server as one program. The other choice was a second sign-in in Rust, which would mean writing Proton's SRP and key handling twice.

### 2026-12-07: The installer saves the Wi-Fi password without testing it (replaced on 2026-12-08)
Testing a Wi-Fi password from the computer means leaving its own network, which would stop the download and the sign-ins, and on a Mac needs extra permissions. So the installer keeps what was typed, and the wall tries it on first boot. If it doesn't work the wall opens Connect to Wi-Fi as it does today. The password is checked for length (8 to 63 characters) on both sides.

### 2026-12-07: Wi-Fi and sign-ins reach the card as a setup file
The wall has no key until it first starts, so the installer can't encrypt for it. It writes `opencal-setup.json` to the boot partition, the only one every computer can read, in plain text, and first boot moves it out and wipes it within seconds of the wall starting. A card lost before its first boot gives away that Wi-Fi password and those sign-ins, which the Done screen says when there are sign-ins, and `security.md` covers. Skipping both steps writes no file.

### 2026-12-07: On a Mac the card is opened with authopen
The first real write on a Mac failed: started as admin, the card writer still got "operation not permitted" opening `/dev/rdiskN`, because macOS's privacy protection guards removable drives from every process, root included. Apple's `authopen` is the supported way, and Raspberry Pi Imager uses it too. It shows the Mac's own password dialog and hands back the open card over a socket. So on a Mac the writer runs as the person and only the card is opened with admin rights, which is less than before. Windows (UAC) and Linux (pkexec) still start the whole writer as admin.

### 2026-12-07: The Mac installer asks for Location to list Wi-Fi
macOS hides Wi-Fi names from apps without Location permission, so the list came back with every name hidden. The installer asks for it with the Mac's own prompt when the Wi-Fi screen opens, then scans through CoreWLAN. It reads no location and keeps nothing; the prompt says it is for the Wi-Fi names. If the person says no, the list is empty and the screen still lets them type a network name.

### 2026-12-07: openCal is GPL-3.0
Issue #43 needs a license before the first release. GPL-3.0 lets anyone use, change and share openCal, and anyone who shares a changed version must share its source too, so it stays free for every family. MIT and Apache-2.0 would let someone close it.

### 2026-12-07: Releases are built by GitHub Actions and unsigned for 1.0
A family should only have to download one file from the release and run it. Pushing a `v*` tag builds the SD card image and the installers for Mac, Windows and Linux on GitHub's machines and makes a draft release, which a person checks on a real Pi and then publishes. Building by hand would need a Mac, a Windows PC and a Linux box for every release. The installers are not signed for 1.0, because signing costs an Apple Developer account and a Windows certificate. So the first open takes one extra click on a Mac and on Windows, which the release notes and the install guide show. Signing can be added later as repository secrets. The flow is page 19 of `diagrams/opencal.drawio`.

### 2026-12-07: The sign-in helper is built with PyInstaller, and the backend's packages are pinned
The installer needs the openCal server as one program it can start without Python on the computer. `make helper` freezes the backend with PyInstaller (`--onefile`), in its own venv, on each computer the release builds for. Its first start takes several seconds while it unpacks, inside the installer's 30 second wait. For 1.0 the backend's direct packages are pinned to exact versions in `pyproject.toml`, so the wall, the bundle and the helper run the same code that passed the tests.

### 2026-12-08: openCal switches the Wi-Fi radio on before a scan
Issue #84: the Wi-Fi list was empty on the wall and in the installer. On the Pi, pi-gen leaves NetworkManager's Wi-Fi off when no country is set, and the image's rfkill step matched no files, so every scan was empty. The image now writes `WirelessEnabled=true`, and the server also runs `nmcli radio wifi on` when it finds the radio off, which the polkit rule allows, so a card made before this fix works too. In the installer, a Mac or Windows 11 without Location permission now says how to allow it instead of showing a blank list, and Linux falls back to NetworkManager's last scan when it won't scan again. The installer also sent its Wi-Fi scan to the sign-in helper's route, which isn't set up until after the Wi-Fi step, so it now answers the scan from the start. The Mac app runs with the hardened runtime, which blocks Location without the `com.apple.security.personal-information.location` entitlement, so it now has it (`installer/src-tauri/Entitlements.plist`), and the wait for the Location prompt is capped at 20 seconds.

### 2026-12-08: The installer checks the Wi-Fi password by joining the network
A wrong password was only found on the wall's first boot, after the card was made. Now Connect in the installer has the computer join the chosen network with the typed password, then go back to the network it was on. A wrong password says so and stays on the Wi-Fi screen. The computer's Wi-Fi drops for a few seconds, which is fine because the Wi-Fi step comes before the download. An open network has nothing to check, and a computer without Wi-Fi can't check, so there the wall checks on first boot as before. After the check the computer is put back on its own network and the installer waits up to 30 seconds until it is there, since the calendar sign-ins come next and need the internet. If it doesn't get back, the screen says to reconnect it. Mac uses CoreWLAN, then turns Wi-Fi off and on so macOS joins its known network again, because that network's password is in the keychain, out of the installer's reach. Linux uses a temporary NetworkManager profile with the password on stdin. Windows uses a temporary profile added with `netsh` from a file only the person can read, deleted as soon as `netsh` has read it. This replaces the 2026-12-07 decision.
