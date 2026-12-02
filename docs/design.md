# Design

For exact hex codes, type sizes, icon rules, component states and interaction, see [ui-ux.md](ui-ux.md).

## Source of truth

- **Figma file:** `openCal`. Page `openCal / Foundations` holds the foundations and page `openCal / Screens` holds the screens.
- **Built by:** `design/figma/foundations.js` for the foundations and one script per screen (`week.js`, `day.js`, `month.js`, `details.js` for the event details sheet, `splash.js` for start up and first run, `states.js` for offline and calendar errors on the main screen, `signin.js` for Proton sign-in, `import.js` for importing a calendar file, `settings.js` for people and calendars, display settings and reconnect needed), run through the Claude Script Runner (see `CLAUDE.md`). The newer screen scripts share helpers in `lib.js`, which goes first: `run.js lib.js day.js --out out --file openCal`. Re-running a script rebuilds what it made. A big script like `settings.js` needs `--timeout 600`, or the bridge drops its exports. Screen scripts reuse the foundations' variables and components, so run `foundations.js` first. Edit the script rather than editing by hand, so the two stay in sync.
- **Exports:** `design/figma/out/*.png`.

## Foundations

| Part | Where |
|---|---|
| Logo: mark, wordmark, app icon | Components `Logo / Mark`, `Logo / Wordmark`, `Logo / App icon` |
| Theme colors | Variables `theme/<token>` in the `openCal` (light) and `openCal dark` collections |
| Person colors | Variables `person/<color>` and `person/<color>-tint` |
| Type | Nunito: Clock 56, Title 30, Heading 20, Day number 22, Event 16 Bold, Body 16, Label 13 Bold, weekday label 13 ExtraBold |
| Shape | Corner radii 8, 12, 14, 20 and pill. Spacing 4, 8, 12, 16, 24, 32. Touch targets at least 48 px. |
| Icons | 27 components `Icon / <name>`, a 24 px grid with a 1.75 stroke |
| Design rules | Board `Design rules`: the principles, design first, and the overused patterns to use sparingly (see [ui-ux.md](ui-ux.md)) |
| Symbols | Person bubble (shown and hidden), event card (and past), all-day pill, more chip, day headers, view and theme switches with the selected shadow, buttons (pressed and disabled), icon button, sync status (synced, syncing, late, offline, error), now line, source chips |

The Figma plan allows one variable mode, so dark values live in their own collection under the same names. Code uses the same token names (see [frontend.md](frontend.md)).

## Look and feel

Friendly and rounded, readable from across the room, with one color per person. It takes cues from family wall calendars without copying any product.

## Process

1. Build or change a screen in Figma, in light and dark.
2. Check it against the overused patterns in [ui-ux.md](ui-ux.md#overused-patterns-to-avoid).
3. Export PNGs and get the owner's approval.
4. Only then build it in Svelte, matching the Figma frame.

## Screens to design (V1)

- [x] Week view, with the header in every sync state
- [x] Day by person
- [x] Month view
- [x] Event details, with Edit and Delete for writable calendars
- [ ] Event editor and on-screen keyboard
- [x] Choose a service: Proton, Google, Outlook, iCloud (only Proton is built in version 1, the rest show "Coming later")
- [x] Proton sign-in: password, 2FA code, human check in a window on the device (phone as fallback), pick calendars
- [x] Sign-in for later: Google (its own page), Outlook (code on a phone), iCloud (app-specific password)
- [x] Start up splash
- [x] Import a calendar file from a USB stick: plug in, pick a file, name it and say whose it is, and a file that can't be read
- [x] People and calendars (settings), with the calendar and edit person sheets and adding a share link
- [x] Display settings (theme, location, week start, how often calendars are checked)
- [x] Empty state: first run, with no calendars yet
- [x] Reconnect needed: a banner across settings, with its calendars waiting to reconnect
- [x] Offline, sync error and save failed states
