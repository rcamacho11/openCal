# UI and UX

How openCal looks, feels and behaves. The Figma file `openCal` (page `openCal / Foundations`) is the visual source of truth. This doc holds the rules and exact values, so code and design stay in step. For the Figma process, see [design.md](design.md).

## Design methodology

1. **Glanceable first.** Someone walking past should see today and what's next in under two seconds. Everything else is one tap away.
2. **People, not calendars.** Color means a person. Never color by calendar account or service.
3. **Design in Figma, then build.** Every screen is drawn in light and dark and approved before code. Code matches the frame. It doesn't improve on it.
4. **Touch only.** There's no mouse or keyboard on the wall. No hover-only actions, every target is at least 48 px, and only one gesture is needed per action. Typing (event titles, Proton sign-in, links) uses openCal's own on-screen keyboard.
5. **Calm by default.** No badges, pop-ups or alerts unless something is wrong. Motion is short and purposeful.
6. **Same idea, day and night.** Dark mode is the same layout with night colors, never a different design.
7. **Test from across the room.** Check every screen on a real 10 inch screen from 2 meters before release.

## How we build

**Design first, in Figma.** Anything new that people will see starts as a Figma frame in light and dark, built by the scripts in `design/figma/`. The owner approves the exported PNGs, and only then is it built in code, matching the frame. This holds for new screens, new components and changes to existing ones. Check the design against [Overused patterns to avoid](#overused-patterns-to-avoid) before asking for approval.

## Screen and grid

| Item | Value |
|---|---|
| Target screen | 1280 × 800, landscape, 10.1 inch |
| Outer padding | 28 px left and right, 24 px top and bottom |
| Gaps | 10 px between day columns, 16 to 20 px between panels |
| Header | Clock and date on the left. Search, view switch, theme and settings on the right. While searching, the search button grows leftwards into a search pill with a close button, and everything else in the header stays. |
| Toolbar | Back, Today, Forward and the range title on the left. Person bubbles on the right. |
| Content | Fills the rest of the screen. Nothing scrolls the whole page. Only inside a day column, if needed. |

## Color

Hex values are the source of truth. In Figma they are variables, with light in the `openCal` collection and dark in `openCal dark`, under the same names. In code they are CSS variables with matching names (`theme/surface` becomes `--theme-surface`).

### Theme tokens

| Token | Light | Dark | Used for |
|---|---|---|---|
| `theme/background` | `#F7F8FA` | `#0E1116` | Page behind everything |
| `theme/surface` | `#FFFFFF` | `#171B22` | Day columns, cards, panels |
| `theme/raised` | `#F0F2F5` | `#1F242D` | Buttons, inputs, chips, switches |
| `theme/line` | `#E3E6EB` | `#2A303A` | Dividers and borders |
| `theme/text` | `#16181D` | `#ECEEF2` | Main text and icons |
| `theme/muted` | `#5B6270` | `#9AA3B2` | Times, labels, hints |
| `theme/accent` | `#2F6FEB` | `#6EA0FF` | Today, links, the main button, the now line |
| `theme/onAccent` | `#FFFFFF` | `#0E1116` | Text and icons on accent or person colors |
| `theme/today` | `#F5F8FE` | `#1B2230` | Background of the current day |
| `theme/success` | `#3A8F36` | `#6CC766` | Synced |
| `theme/warning` | `#B87600` | `#F2B53C` | Sync is late |
| `theme/error` | `#C93D66` | `#FF7A9E` | Sync failed |

### Person colors

Each person picks one color. The **dot** marks the person (their bubble, the dot on an event, all-day pills). The **tint** fills their timed events.

| Name | Light dot | Light tint | Dark dot | Dark tint |
|---|---|---|---|---|
| Blue | `#2F6FEB` | `#E2EBFC` | `#6EA0FF` | `#2A3853` |
| Purple | `#7352D9` | `#EBE7FA` | `#A68CFF` | `#363453` |
| Rose | `#C93D66` | `#F7E4EA` | `#FF7A9E` | `#4A303D` |
| Green | `#3A8F36` | `#E3EFE3` | `#6CC766` | `#2A4131` |
| Amber | `#B87600` | `#F5ECDB` | `#F2B53C` | `#473D28` |
| Teal | `#0F8F7E` | `#DDEFED` | `#3CC7B2` | `#1F4142` |
| Orange | `#D2572A` | `#F9E7E1` | `#FF8F5A` | `#4A352E` |
| Slate | `#5B6B82` | `#E8EAEE` | `#94A3B8` | `#323943` |

Variables: `person/<name>` and `person/<name>-tint`, for example `person/blue-tint`.

### Color rules

- Text on a tint is always `theme/text` (contrast 9:1 or better in both themes).
- Text on a dot color (bubbles and all-day pills) is `theme/onAccent`, in bold, at 14 px or larger.
- Muted text passes WCAG AA on every surface: 6.1:1 light and 6.8:1 dark.
- When two people share a color, add the initial to their events. Don't add an extra hue.
- Never use red or green alone to carry meaning. Status always has a word next to its dot.

## Typography

One family: **Nunito** (Google Fonts, SIL Open Font License), bundled locally for offline use. The fallback is `system-ui, sans-serif`.

| Style | Size / weight | Used for |
|---|---|---|
| Clock | 52 to 56 / ExtraBold (800) | Time in the header |
| Title | 26 to 30 / ExtraBold | Range title ("Nov 29 to Dec 5, 2026"), screen titles |
| Heading | 20 / ExtraBold | Date in the header, panel titles |
| Day number | 22 / ExtraBold, 18 in month cells | Day headers, month cells |
| Event | 15 to 16 / Bold (700) | Event titles |
| Body | 16 / Regular to SemiBold | Settings, details, help text |
| Label | 12 to 13 / Bold to ExtraBold | Times, places, captions, weekday names |
| Mono | JetBrains Mono 13 | Hex codes in design docs only |

Rules: nothing below 12 px. Weekday names are short and uppercase (MON, TUE). Everything else is in sentence case. Times are short ("5:30 PM"). Titles are cut with an ellipsis rather than wrapping beyond two lines.

## Shape, spacing and depth

| Item | Value |
|---|---|
| Spacing steps | 4, 8, 12, 16, 24, 32 |
| Radius | 8 for swatches and small chips, 12 to 14 for event cards and cells, 20 for columns and panels, pill (999) for buttons, switches and all-day events |
| Touch target | 48 px minimum (icon buttons 48 to 52, segmented switch items 44 tall inside a 52 track) |
| Elevation | Flat. The only shadow is the selected switch segment: `0 1px 3px rgba(0,0,0,0.12)`. Depth comes from surface vs background. |
| Borders | 1 px `theme/line`, used sparingly. Prefer a change of surface. |

## Icons

**Pack:** openCal's own set of 31 icons, drawn in the style of [Lucide](https://lucide.dev) (ISC license). In Figma they are components named `Icon / <name>`.

| Spec | Value |
|---|---|
| Grid | 24 × 24, about 2 px padding |
| Stroke | 1.75, round caps and joins, no fill (except small dots) |
| Color | `theme/text` by default. `theme/muted` for secondary. `theme/onAccent` on accent buttons. |
| Display size | 20 to 24 in buttons, 32 in the icon sheet |

Current set: back, forward, today, day, week, month, people, add person, settings, light, dark, auto theme, sync, time, place, list, add, done, close, share link, private, offline, problem, remove, edit, repeat, notes, search, video, sd card, download.

Adding an icon: take the closest Lucide icon and redraw it to the 1.75 stroke on the 24 grid. Add it to `ICONS` in `design/figma/foundations.js` and re-run the script. Lucide's ISC license allows this, so keep its notice in `THIRD_PARTY.md` if paths are copied. No emoji, no filled icon packs, and no brand logos of calendar services. Use the text chips (Proton, Google, Share link) instead.

## Logo

| Asset | Use |
|---|---|
| Mark | A calendar tile with binder tabs and a half-filled circle (day and night). Fill `theme/accent`, inner `theme/onAccent`. |
| Wordmark | Mark plus "openCal" in Nunito ExtraBold. Always a capital C. |
| App icon | A rounded square in `theme/accent` with the day and night circle. Used for the favicon and boot splash. |

Leave clear space around the logo equal to the height of the binder tab. Never recolor it with a person color.

## Components

All of these exist as Figma symbols. States must be designed before code.

| Component | States and notes |
|---|---|
| Person bubble | 40 to 52 px circle in the person dot color, with the initial in `onAccent`. Shown: a ring of 3 px surface plus 2 to 3 px dot color. Hidden: 40% opacity, no ring. |
| Event card | Tint fill, radius 14. Time (Label, muted), dot plus title (Event), place (Label, muted). Past events today: 60% opacity. |
| All-day pill | Dot color fill, pill radius, title in `onAccent` ExtraBold 14. Multi-day events repeat in each day. |
| More chip | "+N more" on `raised`, muted ExtraBold 13. Tapping it opens that day. In month view it sits beside the date, and its tap area covers the top right of the cell to reach 48 px. |
| Day header | Weekday (Label) above the number (Day number). Today: number in an accent circle, weekday in accent. |
| View switch | Day, Week, Month segmented control. Selected: surface with the shadow above. Others: muted text. |
| Theme switch | Auto, Light, Dark segmented control, styled like the view switch. |
| Buttons | Primary: accent fill, `onAccent` text. Secondary: `raised` fill. Icon button: a 48 to 52 circle on `raised`. Pressed: 92% scale for 100 ms. Disabled: 40% opacity. |
| Sync status | Dot plus words: "Synced 2 min ago" (success), "Last sync 3 hours ago" (warning), "Could not reach calendar" (error). |
| Source chip | Service name as text on `raised` (Proton, Google, Share link). |
| Now line | A 2 px accent line with a 12 px dot, in day by person view. |

## Interaction

| Action | Result |
|---|---|
| Tap an event | The details sheet opens from the bottom over the dimmed screen. Tap outside or Close to dismiss. |
| Tap a person bubble | Shows or hides that person everywhere, saved on the device |
| Swipe left or right, or tap the arrows | Next or previous day, week or month |
| Tap Today | Back to the current range |
| Tap a day in month view | Opens that week |
| Tap "+N more" | Opens that day |
| No touch for 2 minutes | Back to today, and sheets close |
| Tap Edit or Delete in event details | Opens the event editor, or asks to confirm the delete. Shown only for writable calendars. |
| Tap + (bottom right) | The editor grows out of the button for a new event. Shown only when a writable calendar exists. |
| Tap the empty part of a day in week view | Opens the event editor for a new event on that day. Only when a writable calendar exists. |
| Tap search | The search button grows into a pill, the results open under the header and push the view down, and the keyboard comes up. Results show as you type. |
| Tap a search result | Search closes, the view in use moves to that event's day, and the event's details sheet opens. Closing the sheet outlines the event in accent for 4 seconds. |
| Long press | Not used |

## Motion

- Theme change: color cross-fade over 1.5 seconds.
- Range change: content slides 24 px and fades, 200 ms, ease-out.
- View change (Day, Week, Month): the thumb behind the chosen word slides to the new one like a drop. Its front edge reaches the new word first (120 ms) and the back edge catches up (180 ms). At the same time the calendar slides out sideways and the new view follows it in, 300 ms, ease-out. Later views (Week after Day, Month after Week) come in from the right and earlier ones from the left. The title ("December 2026", "Nov 29 – Dec 5", "Tuesday, December 1") slides with the calendar and never fades. It slides inside its own space between the range buttons and the people bubbles, so it never passes behind them. The header, people bar and the Back, Today and Forward buttons stay put. Figma: "Main view / 6 view switch motion".
- Pill switches (the view switch, the settings tabs, Theme, Week starts on, Check calendars every): every one moves its thumb the same way, front edge first (120 ms), back edge after (180 ms). Only the view switch also slides the calendar; the others move just the thumb. With reduced motion the thumb jumps. Figma: "Settings / 9 switch motion".
- Settings tabs: switching between People and calendars and Display slides the panel under the top bar like the views, 300 ms, ease-out. Display is the later tab, so it comes in from the right and going back brings People and calendars in from the left. The back button, title, tabs and Sync now stay put. Sheets and the add share link page keep their own motion. Figma: "Settings / 10 tab slide".
- Sheets: slide up 250 ms.
- Search: the button grows leftwards into the pill and the view slides down under the results, 250 ms, ease-out. Closing runs it backwards.
- Button press: 100 ms scale.
- Add button: the + circle grows into the event editor, 300 ms, ease-out. Its corners round off then square, its color turns from accent to the background, and the editor fades in on it in the second half. Closing shrinks it back into the button. Figma: "Main view / 8 add button motion".
- `prefers-reduced-motion`: fades only, no slides.
- Nothing loops or animates while idle, apart from the clock ticking each minute.

## Overused patterns to avoid

Some patterns show up so often in AI made designs that they make a product look generic. None of them is banned. Using one or two on purpose is fine. The problem is reaching for them by habit and stacking them together. Before adding one, ask what it does for someone reading the wall from across the room, and if the answer is nothing, leave it out.

| Pattern | Why it hurts |
|---|---|
| An arrow on every button | The arrow stops meaning "go forward" when it is everywhere. Keep arrows for real navigation, like Back and Forward. |
| Dots between words ("Family · Work · School") | Reads as decoration and is hard to scan. Use spacing or a short list. |
| Eyebrow labels above every heading | Adds a second title nobody reads. Use one only when it adds real context. |
| Cream or beige page backgrounds | Our backgrounds are the theme tokens above. Don't warm them up for style. |
| One italic word in a headline | A trend, not emphasis. Our type is Nunito with no italic styling. |
| Sparkle icons | Means "AI" or "magic" and says nothing about the action. Not in our icon set. |
| Everything inside a card | Cards are for events and panels. Group the rest with spacing and surface changes. |
| The word "quiet" | Overused to sound calm. Say what actually happens. |
| Numbered sections (01, 02, 03) | Implies an order that usually isn't there. Number only real steps. |
| Pulsing green dots | Motion that never stops pulls the eye. Status dots stay still (see Motion). |
| Blurry glows behind the main content | Decoration with no meaning, and it muddies contrast. Depth comes from surfaces. |
| Serif headings mixed into a sans design | One family, Nunito, everywhere. |
| Colored left borders on cards or notes | Looks like a callout template. Use the person tint or a dot instead. |
| Three icon cards in a row | The default feature grid. Lay content out for what it is. |
| A pill badge above the headline | Clutters the top of the screen and competes with the title. |
| The word "real" ("real people", "real time") | Filler that sounds defensive. Drop it. |
| Made up stats ("Loved by 10,000 families") | Never show numbers we can't back up. |
| Two word slogans ("Stay synced.") | Says little. Write a plain sentence instead. |
| Sections fading in on scroll | Our screens don't scroll, and content should be there right away. |
| Dithering or grain textures | Noise on a screen meant to be read at a glance. |

## Screen states

| State | What shows |
|---|---|
| First run | Connect to Wi-Fi (only when offline), then Set your location (found automatically when online, otherwise town search, or Skip for now), then the logo, "Add your first calendar", and three choices: sign in to Proton, paste a share link, or import a calendar file. |
| No events in range | Empty columns with a quiet "Nothing planned" in muted text. Never an illustration that hides the grid. |
| Syncing | Sync status says "Syncing…" with a dot. No spinner over content. |
| Offline | The last data stays visible. Status shows "Offline. Showing events from 9:12 AM" with a warning dot. Offline wins over every other problem, since every calendar fails with it. |
| Calendar error | On the main screen, the status names the calendar ("Could not reach Soccer club", or "Could not reach 2 calendars") with an error dot and a chevron. Tapping the date and status opens Settings, where the error dot on that calendar has a plain message and what to do next. |
| Reconnect needed | A small banner in settings, never over the calendar. |
| Saving an event failed | A plain message in the editor, which stays open with the changes. Nothing changes on the calendar. |

## Writing

- Plain words, short sentences, sentence case. "Add calendar", not "Add Calendar".
- Say what happened and what to do: "Could not reach Proton. We'll try again in 5 minutes."
- No exclamation marks, no jargon (no "ICS", "sync key" or "UID" on screen), no em dashes.
- Times in 12 or 24 hour format, following the device locale.

## Accessibility

- Contrast: WCAG AA for all text in both themes (see the color rules above).
- Targets of at least 48 px, with spacing so a thumb doesn't hit two at once.
- Color is never the only signal: initials, words and position back it up.
- Text can scale 125% in settings without breaking the layout (later).
- Every icon button has an accessible label for screen readers on the LAN admin page.

## Screen inventory (V1)

Tracked in [design.md](design.md): week, day by person, month, search, event details, event editor with the on-screen keyboard, Proton sign-in, import a calendar file, people and calendars, display settings, first run, and offline and error states. Each comes in light and dark.
