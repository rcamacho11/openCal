# Deployment

How openCal gets onto a Raspberry Pi and stays up to date. The scripts in `deploy/pi/` are not written yet. This is the plan they will follow.

## First install

1. Flash **Raspberry Pi OS Lite (64-bit)** with Raspberry Pi Imager. Set the hostname (`opencal`), user, Wi-Fi, time zone, and turn on SSH.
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
     - `opencal-kiosk.service`: `cage -- chromium --kiosk http://127.0.0.1:8000` on tty1. It waits for the server and restarts on failure.
   - turns off screen blanking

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
| A calendar shows a sync error | Settings, then People and calendars. The message there is safe to share. |
| Wrong times | The time zone in Raspberry Pi OS, or the timezone setting in openCal |
