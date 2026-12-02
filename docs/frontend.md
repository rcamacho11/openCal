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
    App.svelte          # shell: header, view switch, polling, idle timer, theme
    lib/api.js          # fetch wrappers for docs/api.md
    lib/dates.js        # week start, ranges, which events fall on which day
    lib/theme.js        # applies light or dark from /api/theme
    lib/tokens.css      # CSS variables, generated from the Figma tokens
    app.css             # base styles: font, page colors, theme fade
    views/DayView.svelte
    views/WeekView.svelte
    views/MonthView.svelte
    components/PeopleBar.svelte
    components/EventCard.svelte
    components/EventDetails.svelte
    components/EventEditor.svelte
    components/Keyboard.svelte    # on-screen keyboard
    components/SyncStatus.svelte
    settings/PeopleAndCalendars.svelte
    settings/ImportFile.svelte
    settings/ProtonSignIn.svelte
    settings/Display.svelte
```

Names match the Figma components where they overlap (Person bubble, Event card, View switch).

## Behavior

- **Polling.** `GET /api/status` runs every 30 seconds. When `sync_version` changes, the visible range is fetched again. `GET /api/theme` runs every 60 seconds.
- **Ranges.** Week view asks for 7 days, and month view for the 6-week grid. The server limits a request to 62 days.
- **Times.** Timed events arrive in UTC and are shown in the device's time zone. All-day events arrive as dates with an exclusive end.
- **Idle.** After 2 minutes with no touch, the view jumps to today and any open sheet closes.
- **Person filter.** Hidden people are saved on the server (`person.visible`), so the choice survives a reboot.
- **Offline.** If the API is unreachable, the screen keeps the last data and shows "Offline" in the status area.
- **Editing.** Edit and Delete show only for writable sources. After a save, the screen waits for the next `sync_version` instead of changing events itself. If saving fails, the editor stays open with the changes and a plain message.
- **Proton sign-in.** The password lives only in the component while the request is sent, then is cleared. It is never put in `localStorage`, `sessionStorage` or the URL.

## Theming

- Colors are CSS variables named after the Figma variables (`--theme-surface`, `--person-blue-tint`, and so on). Light and dark values come from the `openCal` and `openCal dark` collections. A slash becomes a dash and camel case becomes kebab case, so `theme/onAccent` is `--theme-on-accent`.
- `tokens.css` is generated, never edited by hand. Change a color in `design/figma/foundations.js`, run it in Figma, then run `npm run tokens` in `frontend/`. A Vitest test fails if the CSS and the script disagree.
- The theme is set with `data-theme="light"` or `"dark"` on `<html>` and fades over 1.5 seconds.
- The font is Nunito from `@fontsource/nunito` (weights 400, 600, 700, 800). Vite copies the font files into the build, so nothing is fetched from the internet.

## Commands

- `make setup` installs the npm packages. npm 10.9 crashes on Vitest's optional peers, so on npm 10 it runs npm 11 through `npx` instead.
- `make dev` runs the backend on `:8000` and Vite on `:5173`. Vite proxies `/api` to the backend.
- `make build` writes the app into `backend/opencal/static`, which the backend serves at `/`. The backend checks for `index.html` at startup, so restart it after the first build.
- `make test` runs pytest, then Vitest.

## Kiosk details

- No hover states are relied on, and every target is at least 48 px.
- Text selection, the context menu and pinch zoom are disabled in kiosk mode only.
- The cursor is hidden by cage when touch is used.

## Rules

- Never render a share link or secret. The API does not send them anyway.
- All user-supplied text (event titles and notes) is inserted as text, never HTML.
- Design first: a screen or component is built only after its Figma frame is approved (see [ui-ux.md](ui-ux.md#how-we-build)). Match the frame before adding anything that isn't in it.
- Bugs get a failing Vitest test next to the code that broke before the fix (see [testing.md](testing.md#bugs-test-first)).
