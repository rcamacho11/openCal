# Frontend

A Svelte 5 app built with Vite into static files that the backend serves. On the Pi it runs in Chromium kiosk mode. On a dev machine it runs in any browser.

## Layout

```
frontend/
  index.html
  scripts/tokens.js     # writes src/lib/tokens.css from design/figma/foundations.js
  vite.config.js        # proxies /api to :8000 in dev, builds into backend/opencal/static
  src/
    main.js
    App.svelte          # shell: header, view switch, polling, idle timer, theme, settings, first run
    lib/api.js          # fetch wrappers for docs/api.md, and polling
    lib/clock.js        # header clock and date
    lib/dates.js        # week start, ranges, moving a month, which events fall on which day
    lib/details.js      # event details: the day and hours, person, calendar and notes
    lib/humanCheck.js   # the human check: the QR code, and whether Proton's own window is offered
    lib/idle.js         # back to today after 2 minutes with no touch
    lib/day.js          # day view: title, columns, hours, side by side events, the later chip
    lib/month.js        # month view: title, weekday names, each day's events and the more chip
    lib/people.js       # bubble letter and color, and the events left once people are hidden
    lib/settings.js     # settings words: calendar status, place on the people bar, display choices
    lib/signin.js       # sign-in services, the 2FA code, the calendars to add
    lib/usb.js          # words for files on a USB stick: size, saved day, what a file holds
    lib/wifi.js         # when Connect to Wi-Fi opens, its steps and failures, the Wi-Fi row in settings
    lib/swipe.js        # swipe left or right to move a day, a week or a month
    lib/syncStatus.js   # the dot color and words for the sync status
    lib/viewSlide.js    # which way Day, Week and Month slide, and how a switch thumb moves
    lib/theme.js        # applies light or dark from /api/theme
    lib/tokens.css      # CSS variables, generated from the Figma tokens
    lib/week.js         # range title, card colors and times, past cards, how many cards fit
    app.css             # base styles: font, page colors, theme fade
    views/DayView.svelte
    views/WeekView.svelte
    views/MonthView.svelte
    views/FirstRun.svelte         # no calendars yet: three ways to add the first one, or a USB stick and Connect to Wi-Fi with no network
    components/Header.svelte      # clock, date, sync status, search, view switch, theme and settings buttons; the search field while searching
    components/SearchResults.svelte # examples, results, "Go to" a day, nothing found
    components/Bubble.svelte      # a person's letter on their color
    components/Segmented.svelte   # every pill switch, its thumb stretching to the new choice
    components/Toggle.svelte      # the on and off switch
    components/Toolbar.svelte     # back, Today, forward and the range title
    components/DayColumn.svelte   # one day of the week view
    components/DayEvent.svelte    # a timed event on the day grid, sized by its length
    components/MonthDay.svelte    # one day of the month grid
    components/Icon.svelte        # the Figma icons as inline SVG
    components/PeopleBar.svelte   # one bubble per person, tap to show or hide their events
    components/EventCard.svelte
    components/EventDetails.svelte
    components/EventEditor.svelte
    components/Keyboard.svelte    # on-screen keyboard for every text field
    components/SyncStatus.svelte
    components/WifiBars.svelte    # the Wi-Fi icon with 1 to 4 arcs lit
    settings/Settings.svelte      # top bar with back, tabs and Sync now; the tab panels slide like the views
    settings/PeopleAndCalendars.svelte
    settings/PersonSheet.svelte   # name, color, place on the people bar, remove
    settings/CalendarSheet.svelte # on or off, whose, color, editing, replace link, remove
    settings/AddShareLink.svelte  # add a share link, or replace one
    settings/Device.svelte        # Wi-Fi, date and time, location, theme, week start, how often to check
    settings/Sheet.svelte         # the sheet that slides up over the dimmed screen
    settings/Swatches.svelte      # person colors to pick from
    settings/PersonPicker.svelte  # "Whose calendar"
    settings/controls.css         # buttons, chips, setting rows and fields the settings share
    settings/Flow.svelte          # the layout setup and add a calendar screens share: words left, controls right
    settings/Steps.svelte         # the card of steps while connecting or signing in
    settings/AddCalendar.svelte   # sign in, a share link or a USB stick, for one person
    settings/ImportFile.svelte    # a calendar file from a USB stick
    settings/SignIn.svelte        # services; Proton and iCloud sign-in; Google and Outlook link steps; pick calendars
    settings/WifiSetup.svelte     # networks, password, connecting, failed; on first run and in settings
    settings/LocationSetup.svelte # finding, town search, picked, Set automatically, latitude and longitude
```

Names match the Figma components where they overlap (Person bubble, Event card, View switch).

## Behavior

- **Polling.** `GET /api/status` runs every 30 seconds, followed by `GET /api/sources` to find calendars that failed. When `sync_version` changes, the visible range is fetched again. `GET /api/theme` runs every 60 seconds, followed by `GET /api/settings` for the check interval. Polls never overlap, and a failed one tries again on the next turn.
- **Clock.** The clock and date turn over at the start of each minute, in the device's time zone.
- **Sync status.** Offline wins over everything, then "Syncing…", then a calendar that could not be reached ("Could not reach Soccer club", or "Could not reach 2 calendars"), then a late sync, then "Synced 2 min ago". A sync is late after three missed checks, and never sooner than 15 minutes.
- **Ranges.** Week view asks for 7 days, and month view for the 6-week grid. The server limits a request to 62 days.
- **Week view.** Each day shows all-day pills first, then event cards by start time. A card shows its start time, or "Until 1:00 AM" on the day after an event that crossed midnight, or "All day" on a middle day of a long one. Cards on today that have ended show at 60%. What doesn't fit becomes "+N more". The arrows and a swipe move a week, and "Today" jumps back. The week starts on the day in `week_start` from `/api/settings`.
- **View switch.** Day, Week and Month switch the view and keep the day on screen. Tapping "+N more" in the week or month view opens that day in the day view. The thumb behind the chosen word slides to the new one: the edge on the side it moves toward gets there in 120 ms and the other edge in 300 ms, so it stretches like a drop and settles. The calendar and its title slide out together and the new ones follow them in, 300 ms. Later views come in from the right and earlier ones from the left, and opening a week or day from the month view counts too. The title slides inside its own box between the range buttons and the people bar, so it never passes behind them. With reduced motion the thumb jumps and the views fade (`lib/viewSlide.js`).
- **Day view.** One column per shown person, in the people bar's order, under their bubble and name. Events with no person, or a person the screen doesn't know yet, get an "Unassigned" column at the end, only on days that have some. All-day events, and timed ones that cover the whole day, are pills in the row under the names. Timed events sit on an hour grid from 7 AM to 8 PM, sized by their length and at least 30 px tall. The grid starts earlier when an event does. Events that overlap sit side by side, and a card narrower than 150 px shows its title only. Events from 8 PM on go in a chip at the bottom of the column ("Movie night, 8:00 PM" or "2 more later"). On today a line in the accent color marks the time, and events that have ended show at 60%. A column with no events says "Nothing planned". The arrows and a swipe move a day, and "Today" jumps back. It fetches the one day, the same events the week view shows for it.
- **Month view.** A grid of 6 weeks, 42 days, starting on the week start, with the weekday names above it. Days from the months before and after have no card, and their date and events are muted. Today has the today fill and its date in an accent circle. Each day shows two events in the week view's order: all-day ones as solid pills, timed ones as a tint row with a dot. A busier day puts "+N more" beside its date, so the two lines stay events. Tapping a day opens its week, tapping "+N more" opens the day, and tapping an event opens its details. The arrows and a swipe move a month to the 1st, and "Today" jumps back. The click at the end of a swipe is ignored, so a swipe never opens a day.
- **Event details.** Tapping an event in any view opens the details sheet from the bottom, over the dimmed screen. It shows the title, the person, the day and hours ("3:30 to 5:00 PM", "All day", or two days for an event across midnight), "Repeats" for a repeating event, the place, the notes, and the calendar's name with its service. Notes keep their line breaks and are shown as text, so any HTML in them shows as written. Long notes scroll inside the sheet. Edit and Delete show only when the event is writable, and "Read only" shows otherwise. Tapping outside the sheet, Close or Escape closes it. With reduced motion it fades instead of sliding.
- **Colors.** An event's `color` is a person color key or a calendar's `#rrggbb` override. A key uses the person dot and tint tokens, a hex color is mixed into a tint, and anything else (or no person) uses slate.
- **Times.** Timed events arrive in UTC and are shown in the device's time zone. All-day events arrive as dates with an exclusive end.
- **Idle.** After 2 minutes with no touch (a tap, a key or a scroll), the screen jumps to today in the view it was on, and any open sheet, search and the settings screen close. It does this once, then waits for the next touch.
- **Header buttons.** The search button opens search. The theme button goes round Auto, Light and Dark, saved with `PUT /api/settings`, and shows the mode in use. The settings button opens settings. When a calendar can't be reached, tapping the date and status opens settings on the person whose calendar failed.
- **Settings.** Two tabs share a top bar with back and Sync now (`POST /api/sync`). The button is the only sync status on the settings screen. That call only wakes the sync, so the button asks `/api/status` every second until a run has finished, for up to 2 minutes. While it waits, the arrows spin and the button reads "Syncing…". When the run ends it shows a green check and "Synced" for 2 seconds, then goes back to "Sync now". Each change of words and icon fades from one to the next. If the request fails or takes too long, it goes straight back to "Sync now". Every change saves at once, then people and sources are fetched again. If a save fails, the sheet stays open with the server's plain words, or "openCal could not save that. Try again." The server's error text for a calendar is never shown, since it could name the link.
- **People and calendars.** People are on the left, with an "Unassigned" row when some calendars have no person. The right side lists the chosen person's calendars with a status dot, "Can edit" when writing is on, and a switch to turn the calendar off. Add person adds "New person" in the first color nobody has and opens its sheet. The person sheet changes the name, the color and the place on the people bar (Move left and Move right renumber `sort_order`), and removes the person, whose calendars stay unassigned. The calendar sheet turns it on or off, gives it to a person, sets its color (the person's own color means no override), turns writing on for Proton calendars openCal can edit, replaces a share link, and removes it. A reconnect banner shows for each account that needs signing in again.
- **Add a share link.** Name, link and whose calendar. The link is sent once with `POST /api/sources` (or `PATCH` with `url` to replace one), the field is cleared, and the server syncs it at once. The link is never shown again.
- **Keyboard.** openCal's keyboard (`Keyboard.svelte`, layers and key handling in `lib/keyboard.js`) comes up whenever a text field has focus and goes away when focus leaves or the field disappears. It has the letters, numbers and symbols layers from Figma, with 54 px keys. Keys never take the focus, so the caret stays in the field, and each key sends an `input` event, so `bind:value` works as usual. Shift gives one capital, and starts on in an empty field for words. Number fields start on the numbers layer. Next moves to the next field in the same form, and Done on the last field closes the keyboard. While it is up, `--keyboard-space` pads the bottom of the screen and sheets sit on top of it. Nothing typed is kept or logged.
- **Search.** The search button grows leftwards into a search pill with a close button, while the clock, view switch, theme and settings stay put, and the keyboard comes up. The results panel slides open under the header and pushes the view down: the view keeps its height and slides instead of squeezing. With the keyboard up the panel reaches 16 px above it and the view slides all the way out of the bottom, and after Done the panel is 380 px tall and the view slides back up under it (`panelSpace` in `lib/search.js`). The keyboard slides up and down with it. Every move takes 250 ms, uses CSS transitions so a change partway through carries on smoothly, and is instant with reduced motion. Before anything is typed, examples show, and tapping one searches for it. Results come from `GET /api/events/search` 250 ms after the last key: "Coming up" then "Earlier", or "On this day" under a "Go to" row when the words name a day. Each row has the person's bubble, the title, when it is, the place and a "Video call" chip. Hidden people stay hidden. Touches in the results keep the keyboard up until Done. Tapping a result closes search, moves the view in use (day, week or month) to that event's day and opens its details sheet. Closing that sheet outlines the event in accent for 4 seconds. The "Go to" row moves the view to that day, month or year. Close leaves the screen as it was.
- **Device.** Wi-Fi, the date and time, location, theme, week start and how often calendars are checked. Wi-Fi shows the network in use (or the cable) and Change opens the Wi-Fi screen. Date and time shows the clock and the time zone, and whether it was set from the internet. Setting it by hand comes with its own issue, so it has no Change button yet. The other settings each save at once with `PUT /api/settings`, sending the whole object since PUT replaces it. Location opens its own screen (Set your location).
- **First run.** When `/api/sources` answers with no calendars, the wall shows first run instead of an empty week, with sign in, paste a share link and import a calendar file. With no network at all it offers only the USB stick, with Connect to Wi-Fi under it.
- **Connect to Wi-Fi.** `GET /api/network` runs at start and every 30 seconds. When the wall has no calendars and no network (`wifi` true, `connected` null), Connect to Wi-Fi opens before anything else. It lists `GET /api/wifi/networks` with bars, a lock for a password and a check on the one in use, Look again scans again, and Other network takes a hidden network's name. A plugged in cable moves on by itself within 5 seconds. Skip for now goes to first run without Wi-Fi. A network with a password opens the password screen, where the keyboard's last key says Connect. The password is sent once with `POST /api/wifi/connect` and the field is cleared at once. Then three steps show: joined, reaching the internet (up to 30 seconds) and setting the clock (up to 60 seconds), checking `GET /api/network` every second. A wrong password, a network that's gone, no internet or no clock each say so on the failed screen, with a button to type the password again or try again, and Other networks. In settings the same screen has Forget for the network in use, and the calendars stay on the wall while it changes.
- **Set your location.** On first run, after Wi-Fi and before the first calendar, the wall asks for the location when none is set. Online, it opens on Finding your location and calls `POST /api/location/auto`, which saves the nearest town and turns on Set automatically. Then the found page says "Near Portland, Oregon" with Continue or Pick another town. Offline, or when the lookup fails, it opens the town search, with Type latitude and longitude and Skip for now. The search asks `GET /api/places` 150 ms after the last letter and shows only the newest answer. A town opens its picked page from `GET /api/places/{id}`: the town, coordinates, time zone and today's sunrise and sunset in that town's time. Save location (Continue on first run) sends `PUT /api/location {place_id}`. In settings, Change on Location opens the Set automatically page when it is on, or the town search with the switch off. Turning the switch on looks up the location at once. Picking a town or typing latitude and longitude turns it off. The Location row shows the town's name, or the coordinates when they were typed.
- **Add a calendar.** Add calendar in settings opens the three ways in for the chosen person: sign in, paste a share link, or import from a USB stick. Back from each returns to the three ways. Pasting a Google public address (`calendar.google.com` with `/public/` in it) shows a red line under the field: it only works for a public calendar, so use Secret address in iCal format or the link you subscribed with. Adding stays possible, since a public calendar does work. When the backend's sync error is "Google says this calendar isn't public", the calendar's sheet says what to do instead of "Could not reach this link". The row keeps the short words.
- **Import from a USB stick.** It asks `GET /api/usb/files` every 2 seconds and waits for a stick. Then it lists the calendar files, newest first, with the day saved and the size. Files over 10 MB are at 40% and can't be picked. Tapping a file asks `GET /api/usb/files/{id}`: a file that can't be read is outlined in red with "Nothing was added", and one that reads opens Name this calendar with its event count and days, a name made from the file name, and whose calendar. Import calendar sends `POST /api/sources/import/usb` with the file's id, never a path.
- **Sign in.** The service list has Proton, Google, Outlook and iCloud. Google and Outlook are added by their share link, so tapping either shows four steps on a computer (`LINK_STEPS` in `lib/signin.js`) and Paste the link opens Paste a share link. Google's steps find the secret address and note that subscribed calendars have none. Outlook's publish the calendar and copy the ICS link, and note that work accounts may have publishing turned off. iCloud asks for the Apple ID email and an app-specific password, with Show, and a refused password says so in red and clears the field. Proton asks for the email or username (the keyboard has @) and the password, with Show. Signing in shows its steps. Proton may ask for a 2FA code, typed on a number pad or a real keyboard, or a human check. Proton's check page refuses to load inside another site, so the wall shows a QR code of the check link to solve on a phone, drawn on the device (`lib/humanCheck.js`). Off the kiosk, Solve it here opens Proton's page in its own window. The kiosk starts at `/?kiosk`, and there it only offers the phone, since another window can't be left by touch. Done tells the backend to try again. A wrong password or code says so in red and clears the field. Then every calendar the account can see is listed, ticked and given to the chosen person, each with its own person picker, plus a switch to add and change events from the wall. Add N calendars adds them with `POST /api/sources`, with writing on where the service allows it. Calendars the account already shows are left out, so Reconnect on the banner signs in again on the account's own service, at the password for Proton and iCloud with the name filled in.
- **Person filter.** The people bar sits on the right of the toolbar, in the order from `GET /api/people`. A tap on a bubble shows or hides that person's events in every view. A shown bubble has a ring in the person's color, and a hidden one is at 40% with no ring. The choice is saved with `PATCH /api/people/{id}` (`person.visible`), so it survives a reboot. The bubble changes at once and goes back if saving fails. Events with no person always show. People are fetched again whenever `sync_version` changes.
- **Offline.** If `/api/status` fails or takes over 10 seconds, the screen keeps the last data and shows "Offline. Showing events from 9:12 AM", using the last sync it heard about. So "Offline" shows within 30 seconds of the backend stopping.
- **Editing.** Edit and Delete show only for writable sources. When some calendar is writable, a round + button sits 12 px in from the bottom right corner of the day, week and month views (`AddButton.svelte`). It opens a new event on today when today is on screen, otherwise on the day shown, the first day of the week or the 1st of the month (`addDay` in `lib/editor.js`). The editor grows out of the button: the circle widens to the whole screen in 300 ms, ease-out, rounding off as it goes and turning from accent to the background, and the editor fades in on it in the second half. Then the title is focused and the keyboard slides up. Close and Save shrink it back into the button, with the keyboard going down at the same time. Opened from Edit, or with reduced motion, it fades in 200 ms. The button hides while search is open. Tapping the empty part of a day in week view also opens a new event on that day, starting at the next whole hour today or 9:00 AM on another day, but only when some calendar is writable. The editor covers the screen: title, calendar, place and notes on the left, All day, Starts and Ends on the right with the length under Ends. Text fields type with openCal's keyboard. The date and time fields open the time picker in the keyboard's place, with the week, the hour with AM and PM, and the minutes in steps of 15. Changing the start moves the end with it. Only writable calendars are offered, and when editing the others show at 40%, since a change can't move an event to another calendar. Save sends `POST` or `PATCH /api/events`. A repeating event first asks which ones change, and Delete asks the same: only this one, or every repeat. Proton can change only every repeat, so its first choice shows at 40% with why. The rule itself can't be changed on the wall, so a repeating event says to use the service. After a save, the screen waits for the next `sync_version` instead of changing events itself (`waitForVersion` in `lib/editor.js`). If saving fails, the editor stays open with the changes and a plain message naming the service, and a failed delete says so in the confirm.
- **Passwords.** A Proton or Wi-Fi password lives only in its field until it is sent, and the field is cleared as the request leaves. It is never put in `localStorage`, `sessionStorage` or the URL.

## Theming

- Colors are CSS variables named after the Figma variables (`--theme-surface`, `--person-blue-tint`, and so on). Light and dark values come from the `openCal` and `openCal dark` collections. A slash becomes a dash and camel case becomes kebab case, so `theme/onAccent` is `--theme-on-accent`.
- `tokens.css` is generated, never edited by hand. Change a color in `design/figma/foundations.js`, run it in Figma, then run `npm run tokens` in `frontend/`. A Vitest test fails if the CSS and the script disagree.
- The theme is set with `data-theme="light"` or `"dark"` on `<html>` from `effective` in `/api/theme`. A change fades every color over 1.5 seconds: `lib/theme.js` adds the `theme-fade` class for that long. The first answer after loading applies without a fade, so a screen started at night doesn't fade in from light.
- The font is Nunito from `@fontsource/nunito` (weights 400, 600, 700, 800). Vite copies the font files into the build, so nothing is fetched from the internet.

## Commands

- `make setup` installs the npm packages. npm 10.9 crashes on Vitest's optional peers, so on npm 10 it runs npm 11 through `npx` instead.
- `make dev` runs the backend on `:8000` and Vite on `:5173`. Vite proxies `/api` to the backend.
- `make build` writes the app into `backend/opencal/static`, which the backend serves at `/`. The backend checks for `index.html` at startup, so restart it after the first build.
- `make test` runs pytest, then Vitest.
- `npm run build:installer` builds the installer's page (`installer.html`, `src/installer/`) into `installer/dist` for Tauri, and `npm run dev:installer` serves it on `:5174`. It reuses the wall's Wi-Fi and sign-in screens; `src/lib/installer.js` has the steps, words and the bridge to the Rust core.

## Kiosk details

- No hover states are relied on, and every target is at least 48 px.
- Text selection, the context menu and pinch zoom are disabled in kiosk mode only.
- The cursor is hidden by cage when touch is used.

## Rules

- Never render a share link or secret. The API does not send them anyway.
- All user-supplied text (event titles and notes) is inserted as text, never HTML.
- Design first: a screen or component is built only after its Figma frame is approved (see [ui-ux.md](ui-ux.md#how-we-build)). Match the frame before adding anything that isn't in it.
- Bugs get a failing Vitest test next to the code that broke before the fix (see [testing.md](testing.md#bugs-test-first)).
