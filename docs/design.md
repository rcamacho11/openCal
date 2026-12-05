# Design

For exact hex codes, type sizes, icon rules, component states and interaction, see [ui-ux.md](ui-ux.md).

## Source of truth

- **Figma file:** `openCal`. Page `openCal / Foundations` holds the foundations and page `openCal / Screens` holds the screens and the prototype.
- **Built by:** `design/figma/foundations.js` for the foundations and one script per screen (`week.js`, `day.js`, `month.js`, `details.js` for the event details sheet, `editor.js` for the event editor, `splash.js` for start up and first run, `states.js` for offline and calendar errors on the main screen, `signin.js` for sign-in, `import.js` for importing a calendar file, `settings.js` for people and calendars, display settings and reconnect needed), run through the local Figma script bridge (see `CLAUDE.md`). Every script shares helpers in `lib.js`, which goes first: `run.js lib.js day.js --out out --file openCal`. Re-running a script rebuilds what it made. A big script like `settings.js` needs `--timeout 600`, or the bridge drops its exports. Screen scripts reuse the foundations' variables and components, so run `foundations.js` first. Edit the script rather than editing by hand, so the two stay in sync.
- **Exports:** `design/figma/out/*.png`.

## Page layout

Every script ends by calling `organize()` in `lib.js`, which lays out both pages and rebuilds the prototype links. To do only that, run `run.js lib.js organize.js --file openCal`. The order of sections, the links and the motion are tables at the end of `lib.js`, so a change there is a change to the file.

**Foundations** is one column of sections, top to bottom: Logo, Color, Type and shape, Icons, Symbols, Design rules, Component masters. Light boards sit on the left and dark on the right.

**Screens** is one row of sections, left to right, in the order a person meets them:

| Section | Frames |
|---|---|
| 1 Start up | `Start /` splash, first run |
| 2 Main views | `Main view /` week, day, busy day, month, and the sync states board |
| 3 Event details and editor | `Event details /` and `Event editor /` |
| 4 Settings | `Settings /` |
| 5 Sign in | `Sign in /` |
| 6 Import | `Import /` |
| 7 Offline and errors | `States /` offline, calendar error, and the problem words board |

Each frame is named `<Flow> / <n> <what>, <light or dark>`, for example `Settings / 6 display, dark`. Inside a section the frames run top to bottom by number, with light on the left and dark beside it.

## Prototype

Open the `openCal / Screens` page and press Present, or pick a flow in the Prototype panel:

| Flow | Starts at |
|---|---|
| openCal, openCal dark | The start up splash. It moves on to first run by itself after 1.5 seconds. |
| Offline, Calendar error | The main screen in that state, since these come from the network, not a tap |
| Sign in for later, and dark | Choose a service with Google, Outlook and iCloud, which are not in version 1 |

From the splash every version 1 screen can be reached by tapping. The view switch, Theme, Settings, event cards, "+N more", buttons, sheets, Close and Back are all linked. Theme jumps to the same screen in the other theme. Close, Back and tapping the dimmed screen go back one step.

A few links stand in for things a person can't tap in Figma:

- Signing in to Proton waits 2 seconds on "Signing in", and plugging in the USB stick waits 2 seconds.
- The first Sign in shows the wrong password screen, and the second goes on, so both can be seen.
- Saving a repeating event shows the save failed screen, and Save there succeeds.
- Tapping the empty Saturday in week view opens a new event, since the main screen has no Add button yet.

Motion follows [ui-ux.md](ui-ux.md#motion): sheets slide up in 250 ms with the screen behind them kept still, dialogs and confirmations fade in 150 ms, view and tab changes use smart animate in 200 ms, theme changes cross-fade in 1.5 seconds, and other screens fade in 200 ms. Keyboard layers change at once.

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
- [x] Search: open with examples, by name, by day, video calls, nothing found, and the found event outlined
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
