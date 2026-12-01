# Devices

openCal is a web app served by a small local server, so it runs anywhere a modern browser runs. The **wall device** is what we design and test for. Everything else is for development or optional.

## Wall device (supported)

| Part | Recommended | Minimum | Notes |
|---|---|---|---|
| Board | Raspberry Pi 5 (4 GB) | Raspberry Pi 4 (2 GB) | A Pi 3 or Zero 2 W is too slow for Chromium with this UI. |
| Storage | 32 GB+ A2 microSD or a USB SSD | 16 GB microSD | An SSD lasts longer, since SQLite writes every few minutes. |
| Screen | 10.1 inch, 1280 × 800, capacitive touch, HDMI + USB | 7 inch official Pi touch display | The design targets 1280 × 800. Other sizes scale. |
| Power | Official Pi power supply | | Under-voltage causes random crashes. |
| Network | Wi-Fi or Ethernet | | Only outbound HTTPS to calendar services. |
| OS | Raspberry Pi OS Lite, 64-bit, current release | | No desktop. The kiosk runs under cage. |

Orientation: landscape first. Portrait (800 × 1280) is a later layout.

## Development machines (supported for development)

| Platform | Use |
|---|---|
| macOS | Main dev machine. `make dev`, then open the UI in Chrome at 1280 × 800. |
| Linux (x86 or ARM) | Same as macOS. It can also run the kiosk setup for testing. |
| Windows | Works through WSL2. Not tested by us. |

## Other displays (best effort)

Because the screen is a web page, these work if they can reach the server:

| Device | How | State |
|---|---|---|
| Old Android tablet or iPad | Browser in full screen, pointed at a LAN-enabled openCal server | Possible once LAN access with pairing exists (V2). Not tested. |
| Any laptop browser | The same | Used for the admin page in V2. |
| Smart TV | TV browser | Not planned. |
| ESP32 + e-ink | A separate "today only" glance display that reads the API | An idea for later. |

## Not supported

- Raspberry Pi Zero, Zero 2 W, 1, 2 and 3.
- Running without a screen as a pure calendar server. It works, but is not a goal.
- iOS or Android native apps.
