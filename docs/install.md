# Install openCal

This guide puts openCal on a wall in about 20 minutes, with no typing on the Pi. Developers who want to install over SSH can follow [deployment.md](deployment.md) instead.

## What you need

- A Raspberry Pi 4 or 5 with a touchscreen, and its power supply
- An SD card of 8 GB or more
- A Mac, Windows or Linux computer with an SD card reader
- Your Wi-Fi name and password, and your calendar sign-ins if you want them set up now

## 1. Download the installer

Go to the [latest release](https://github.com/rcamacho11/openCal/releases/latest) and download the file for your computer from Assets:

| Computer | File |
|---|---|
| Mac with Apple silicon (M1 or newer) | `openCal-Installer-<version>-mac-apple-silicon.dmg` |
| Mac with Intel | `openCal-Installer-<version>-mac-intel.dmg` |
| Windows | `openCal-Installer-<version>-windows.exe` |
| Linux | `openCal-Installer-<version>-linux.AppImage` |

Not sure which Mac you have? Apple menu, About This Mac: "Chip" means Apple silicon, "Processor" means Intel.

You don't need the `.img.xz` file. The installer downloads it.

## 2. Open it the first time

The installer isn't signed yet, so your computer asks once whether you trust it. This is expected.

**Mac.** Open the `.dmg` and drag openCal Installer to Applications. Open it from Applications. The Mac says it can't check it: click Done. Open System Settings, Privacy and Security, scroll down to "openCal Installer was blocked" and click Open Anyway, then enter your password. From then on it opens normally.

**Windows.** Run the `.exe`. If SmartScreen says "Windows protected your PC", click More info, then Run anyway. It installs openCal Installer and opens it.

**Linux.** Make the file runnable, then open it:

```bash
chmod +x openCal-Installer-*.AppImage
./openCal-Installer-*.AppImage
```

## 3. Make the card

1. Welcome shows the newest openCal and its size. Continue.
2. Put in the SD card and pick it. Only removable cards are listed, never your computer's own disks.
3. Wi-Fi: pick your network and type its password, or Skip and set it up on the wall. The installer checks the password by joining the network for a few seconds, then your computer goes back to its own network. If the password is wrong it says so.
4. Calendars: sign in to Proton, Outlook or iCloud, or paste share links, or Skip.
5. Erase and write. Your computer asks for its password so the installer can write the card. Writing and checking takes 5 to 15 minutes.

When it says Your card is ready, take the card out. Until the wall first starts, the card holds your Wi-Fi password and sign-ins, so keep it safe.

## 4. Start the wall

Put the card in the Pi, with the touchscreen attached, and turn it on. The first start takes a few minutes and restarts once. Then you see your calendar, or the wall asks for anything you skipped.

## If something goes wrong

| Problem | What to do |
|---|---|
| The installer says there's no internet | Check your connection. Or download `opencal-<version>.img.xz` from the release and choose Use a file I already have |
| My card isn't listed | Take it out, put it back in, and click Look again. Cards under 8 GB are too small |
| The check found differences | The card may be failing. Try another card |
| The Wi-Fi list asks for Location | Your Mac or Windows 11 hides Wi-Fi names until the installer may use Location. Turn it on for openCal Installer in Privacy settings and click Look again, or type the name with Other network |
| The wall asks for Wi-Fi | The password didn't work. Choose your network on the wall and type it again |

More help is in [deployment.md](deployment.md) under Troubleshooting.
