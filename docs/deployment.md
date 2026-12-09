# Deployment

How openCal gets onto a Raspberry Pi and stays up to date. There are two ways: a ready-made SD card image for families, and an install over SSH for developers. Both use the same bundle, `deploy/pi/install.sh` and the same two services. The install scripts are not written yet, and this is the design they will follow (issue #74). The polkit and udev rules they install are already there. The diagrams are pages 15 to 17 of `diagrams/opencal.drawio`.

## On the Pi

| Path or unit | What |
|---|---|
| `/opt/opencal/releases/<id>/` | One release: `deploy/` and its own `venv/` with openCal installed. The id is the UTC date and time and the git commit. |
| `/opt/opencal/current`, `previous` | Links to the running release and the one before. Only these two are kept. |
| `/var/lib/opencal/` | `opencal.db`, `secret.key` (mode `0600`) and `backups/`. Owned by `opencal`, mode `0700`. Never inside a release or the image. |
| `opencal.service` | The server as user `opencal`, on `127.0.0.1:8000` only, with `OPENCAL_DATA_DIR=/var/lib/opencal`. Restarts on failure. |
| `opencal-kiosk.service` | `cage -- chromium --kiosk http://127.0.0.1:8000/?kiosk` on tty1 as user `opencal-kiosk`. It waits for `GET /api/status`, then starts, and restarts if it stops. The `?kiosk` tells the screen it can't open a second window, so Proton's human check is offered on a phone only. |

Two users keep the browser away from secrets. `opencal` runs the server, owns the data dir and the key, and is the one member of the `opencal` group that the polkit rules check. `opencal-kiosk` runs cage and Chromium and can't read `/var/lib/opencal`. The login user is only for SSH and is never used by openCal.

## The bundle

`make bundle` builds `opencal-<id>.tar.gz`, which holds everything the Pi needs, so installing never downloads anything and works before the wall has Wi-Fi. Wi-Fi is set up afterwards, in the app.

| Part | What |
|---|---|
| `RELEASE`, `BUNDLE` | The release id, and what the bundle was built for: Raspberry Pi OS bookworm, arm64, its Python version. |
| `deploy/` | The Pi files: `install.sh`, both services, the polkit and udev rules. |
| `wheels/` | openCal, with the frontend built into it, and every Python dependency as arm64 wheels. `pip install --no-index` reads only these. |
| `debs/` | `python3-venv`, `cage`, Chromium and their dependencies, as a local apt repository. apt is pointed at it alone. |

It is built in Docker (arm64, Raspberry Pi OS bookworm), on the dev machine only. Docker is never needed on the Pi. `install.sh` refuses a bundle built for another architecture or Python version, with a plain message, instead of half installing it.

## Image for families

1. Download `opencal-<version>.img.xz` from the GitHub release.
2. Flash it with Raspberry Pi Imager (Use custom). Wi-Fi, SSH and a user can be set in Imager, and all three are optional.
3. Put the card in the Pi with the touchscreen attached and turn it on.

The first boot grows the card and restarts once. Then the wall opens Connect to Wi-Fi if there is no cable and no Wi-Fi, then Set your location, then first run. No laptop is needed. The image holds no key, no database and no Wi-Fi password, so every wall makes its own key the first time the server starts.

In the image SSH is off and the `opencal-admin` user has a locked password. Raspberry Pi OS normally keeps Wi-Fi switched off until a country is chosen: pi-gen writes `WirelessEnabled=false` into `/var/lib/NetworkManager/NetworkManager.state`. The image writes `WirelessEnabled=true` there instead, and the build fails if it isn't, so the radio starts on with the world regulatory domain, which is allowed everywhere, and Connect to Wi-Fi can scan straight away. The server also switches the radio on before a scan if it finds it off. To update an image install, flash the new image, or turn on SSH in Imager and use `make deploy`.

Building the image: `make image` (`deploy/pi/image/build-image.sh`) runs `pi-gen`, pinned to a Raspberry Pi OS release tag, in Docker on Raspberry Pi OS Lite (64-bit), stages 0 to 2, then `deploy/pi/image/stage-opencal`, which copies the bundle in and runs `install.sh --image`. Docker is needed only on the machine that builds the image, never on the Pi. The build fails if the image has a data dir, a key or a Wi-Fi password in it.

## The openCal installer

The openCal installer makes a card from a Mac, Windows or Linux computer, with no Raspberry Pi Imager and no typing on the wall. It is a small desktop app in `installer/`, built with Tauri and Rust, and it shows the wall's own Svelte screens. The flow is page 18 of `diagrams/opencal.drawio`.

1. Welcome: the installer finds the newest image on GitHub (`opencal-<version>.img.xz` and its `.sha256`). Offline, or for a test build, Use an image file picks one from disk.
2. Choose your SD card: only removable cards are listed, never the computer's own disks. Cards under 7 GB show as too small.
3. Wi-Fi: the wall's Connect to Wi-Fi screen, with the networks the computer can see. The password is kept, not tested, because switching the computer's network would stop the download and the sign-ins. The wall tries it on first boot and opens Connect to Wi-Fi if it doesn't work. Skip leaves the wall to ask.
4. Calendars: the wall's own sign-in screens (Proton, Outlook, iCloud, share links), or Skip. They talk to the sign-in helper: the openCal server started in setup mode on `127.0.0.1`, on a random port, with its data in a temporary folder that is deleted when the installer closes.
5. Erase this card?: names the card, the Wi-Fi and the calendars. Erase and write asks for the computer's admin password to start the card writer: Windows' UAC or Linux's pkexec. On a Mac the writer runs as the person, and Apple's `authopen` asks for the password to open the card alone, because macOS refuses even an admin the raw card.

The card writer downloads the image if needed and checks its SHA-256, writes it, reads it all back and compares, then adds `opencal-setup.json` to the boot partition. It writes that file through the card itself, so nothing is mounted. With no Wi-Fi and no calendars there is no file, and the card is the plain image.

On first boot `opencal-setup.service` runs `python -m opencal.firstboot` as root, before NetworkManager and openCal start. It saves the Wi-Fi as a NetworkManager connection, moves the rest to `/var/lib/opencal/setup.json` (mode `0600`, owned by the service user), and wipes the file on the boot partition. When the server starts it imports the people and calendars, encrypting every secret as usual, and wipes `setup.json`. A broken file is wiped too and the wall starts as if there were none.

Building: `make installer` builds the card writer and the app for the computer it runs on, and needs Rust (https://rustup.rs). The app expects the sign-in helper as a single program in `installer/src-tauri/helper/`, which `make helper` builds with PyInstaller in its own venv (`.build/helper-venv`). Its first start takes up to about 10 seconds while it unpacks, and the installer waits 30. `make installer-dev` runs it with the backend from `.venv` instead. The core's tests run with `cargo test` in `installer/`, and `make test` runs them when Rust is installed.

## Releases

A release is how a family gets openCal: they open the repo, click Download openCal in the README, which goes to `releases/latest`, download the installer for their computer and run it. The installer then fetches the SD card image from the same release. The steps for families are in [install.md](install.md). The flow is page 19 of `diagrams/opencal.drawio`.

| File on the release | For |
|---|---|
| `openCal-Installer-<version>-mac-apple-silicon.dmg`, `-mac-intel.dmg` | Macs |
| `openCal-Installer-<version>-windows.exe` | Windows |
| `openCal-Installer-<version>-linux.AppImage` | Linux |
| `opencal-<version>.img.xz` and `.sha256` | The SD card image, which the installer downloads |
| `SHA256SUMS` | Every file's checksum |

1. A person runs `make version V=1.0.0`, which writes the same version into `backend/pyproject.toml`, `frontend/package.json`, `installer/Cargo.toml` and `tauri.conf.json`, and merges it with the release notes in a pull request.
2. They tag `main` with `v1.0.0` and push the tag.
3. `.github/workflows/release.yml` checks that the tag matches every version file and runs `make test`. Either failing stops the release.
4. It builds the image on an arm64 Linux machine (`make bundle`, `make image`) and the installers on Mac (Apple silicon and Intel), Windows and Linux at the same time. Each installer job runs `make installer`, which first runs `make helper` to build the sign-in helper as one program with PyInstaller.
5. It makes a draft release with every file and `SHA256SUMS`, and notes that explain the first open.
6. The person downloads one installer, makes a card and boots a Pi, then presses Publish.

A tag like `v1.1.0-rc.1` makes a pre-release from files that say `1.1.0`. The installer skips pre-releases, so a test build never reaches families, and the commit that passed as a release candidate can be tagged `v1.1.0` unchanged. Only a person tags and publishes. Agents never do either.

The installers are unsigned for 1.0. The first time, a Mac asks the person to open System Settings, Privacy and Security and click Open Anyway, and Windows shows More info, then Run anyway. The release notes and the install guide show both. The Mac app is signed ad hoc (`signingIdentity: "-"`), because Apple silicon calls a fully unsigned download damaged and offers no Open Anyway. Signing can be added later as repository secrets without changing the steps.

## Install over SSH (developers)

1. Flash **Raspberry Pi OS Lite (64-bit)** with Raspberry Pi Imager. Set the hostname (`opencal`), user, time zone, and turn on SSH. Setting Wi-Fi here is optional.
2. Boot the Pi with the touchscreen attached.
3. From the dev machine: `make deploy PI=user@opencal.local`. This runs `make bundle`, copies the bundle over SSH, unpacks it in `/tmp` and runs `sudo deploy/pi/install.sh`.

`install.sh` on the Pi:

- checks the bundle matches the Pi, then installs `python3-venv`, `cage` and Chromium from `debs/` if they are missing
- creates the `opencal` and `opencal-kiosk` users and the `opencal` group, once
- copies the release into `/opt/opencal/releases/<id>` and builds its venv from `wheels/`
- installs both units, the polkit rules `50-opencal-network.rules` and `51-opencal-timezone.rules`, the udev rule `99-opencal-usb.rules` and `/media/opencal`
- turns off console blanking (`consoleblank=0`); cage has no idle manager, so the screen stays on
- backs up `opencal.db` into `backups/`, then points `current` at the new release and `previous` at the old one
- restarts `opencal` and waits up to 30 seconds for `GET /api/status`
- if it answers, restarts the kiosk and deletes older releases; if not, it switches back, restores the backup and exits with an error

Nothing is downloaded on the Pi, so a deploy works with the wall offline.

## Updating and rolling back

`make deploy` again. The install script is safe to re-run: it skips what is already there, never touches the key, and migrations run at startup.

`sudo /opt/opencal/current/deploy/pi/rollback.sh` switches `current` back to `previous`, restores the database from just before that deploy (keeping the newer one as `opencal.db.rolled-back`), and restarts both services. The backup is there because a newer release may have changed the database. Calendars sync again, so only settings and local changes made since the deploy are lost.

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
| A deploy said rolled back | `journalctl -u opencal` for why the new release didn't start |
| "Offline" on screen | `systemctl status opencal`, and the network |
| Wi-Fi list is empty or Connect fails at once | `nmcli general status` and `nmcli radio wifi` (should say `enabled`), `rfkill list`, and that `/etc/polkit-1/rules.d/50-opencal-network.rules` is there |
| A USB stick never shows up | `ls /media/opencal`, then `journalctl -t systemd-mount` |
| A calendar shows a sync error | Settings, then People and calendars. The message there is safe to share. |
| Wrong times | The location in Settings, Device (it sets the time zone), `timedatectl` on the Pi, and that `/etc/polkit-1/rules.d/51-opencal-timezone.rules` is there |
