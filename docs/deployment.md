# Deployment

How openCal gets onto a Raspberry Pi and stays up to date. The install scripts in `deploy/pi/` are not written yet. This is the plan they will follow. The polkit and udev rules they install are already there.

## First install

1. Flash **Raspberry Pi OS Lite (64-bit)** with Raspberry Pi Imager. Set the hostname (`opencal`), user, time zone, and turn on SSH. Setting Wi-Fi here is optional: a wall with no network asks for it on screen (see below).
2. Boot the Pi with the touchscreen attached.
3. From the dev machine: `make deploy PI=user@opencal.local`. This:
   - builds the frontend
   - copies `backend/` and `deploy/` to `~/opencal` on the Pi
   - runs `deploy/pi/install.sh`
4. `install.sh` on the Pi:
   - installs `python3-venv`, `cage` and `chromium`
   - creates a venv and installs the backend
   - creates the data dir and the secret key (mode `0600`)
   - installs and enables two systemd units:
     - `opencal.service`: the server on `127.0.0.1:8000`, restarting on failure
     - `opencal-kiosk.service`: `cage -- chromium --kiosk http://127.0.0.1:8000/?kiosk`. The `?kiosk` tells the screen it can't open a second window, so Proton's human check is offered on a phone only. on tty1. It waits for the server and restarts on failure.
   - turns off screen blanking
   - copies `deploy/pi/50-opencal-network.rules` to `/etc/polkit-1/rules.d/`, so the service user can scan and join Wi-Fi through NetworkManager
   - copies `deploy/pi/51-opencal-timezone.rules` to `/etc/polkit-1/rules.d/`, so the service user can set the system time zone to match the location, and nothing else about the clock
   - copies `deploy/pi/99-opencal-usb.rules` to `/etc/udev/rules.d/` and creates `/media/opencal`, so USB sticks mount read-only for import

## Wi-Fi on the wall

When the wall has no calendars yet and no network (no cable and no Wi-Fi), it opens Connect to Wi-Fi before anything else. Pick a network, type its password on the on-screen keyboard or a real keyboard, and the wall joins it, checks the internet and waits for the clock to be set. A plugged in cable skips the step, and Skip for now goes to first run without Wi-Fi, where a calendar can still be imported from a USB stick. Later, Settings, Device, Wi-Fi changes or forgets the network.

This uses NetworkManager, which Raspberry Pi OS uses since Bookworm. To try it by hand on the Pi: `nmcli device wifi list`.

## Adding calendars before LAN admin exists (V1)

From a laptop on the same network:

```
ssh -L 8000:127.0.0.1:8000 user@opencal.local
```

Then open `http://localhost:8000` and use Settings to paste share links, import calendar files or sign in to Proton. Nothing is exposed to the LAN. All of these can also be done on the wall itself with the on-screen keyboard.

## Updating

`make deploy` again. The install script is safe to re-run: it keeps the data dir and the key, applies migrations at startup, and restarts the services. Each deploy keeps the previous release in `~/opencal/releases/`, and `deploy/pi/rollback.sh` switches back to it.

## Optional: Docker

A `Dockerfile` may be added for people who already run Docker. The Pi install never depends on it.

## Night mode and the screen

The theme turns dark at sunset. Turning the backlight off on a schedule depends on the screen and is a later option.

## Troubleshooting

| Problem | Check |
|---|---|
| Black screen | `systemctl status opencal-kiosk`, then `journalctl -u opencal-kiosk` |
| "Offline" on screen | `systemctl status opencal`, and the network |
| Wi-Fi list is empty or Connect fails at once | `nmcli general status`, and that `/etc/polkit-1/rules.d/50-opencal-network.rules` is there |
| A USB stick never shows up | `ls /media/opencal`, then `journalctl -t systemd-mount` |
| A calendar shows a sync error | Settings, then People and calendars. The message there is safe to share. |
| Wrong times | The location in Settings, Device (it sets the time zone), `timedatectl` on the Pi, and that `/etc/polkit-1/rules.d/51-opencal-timezone.rules` is there |
