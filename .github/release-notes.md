## Install openCal {{VERSION}}

You need a Raspberry Pi 4 or 5 with a touchscreen, an SD card of 8 GB or more, and a computer with an SD card reader.

1. Download the installer for your computer from **Assets** below:

   | Computer | File |
   |---|---|
   | Mac with Apple silicon (M1 or newer) | `openCal-Installer-{{VERSION}}-mac-apple-silicon.dmg` |
   | Mac with Intel | `openCal-Installer-{{VERSION}}-mac-intel.dmg` |
   | Windows | `openCal-Installer-{{VERSION}}-windows.exe` |
   | Linux | `openCal-Installer-{{VERSION}}-linux.AppImage` |

2. Open it, put in your SD card, and follow the screens. The installer downloads openCal for the Pi by itself, so you don't need the `.img.xz` file.
3. Put the card in the Pi and turn it on.

### The first time you open it

The installer isn't signed yet, so your computer asks once:

- **Mac:** open the `.dmg` and drag openCal Installer to Applications. Open it, and when the Mac says it can't check it, click Done. Then open System Settings, Privacy and Security, scroll down and click **Open Anyway**.
- **Windows:** when SmartScreen says it protected your PC, click **More info**, then **Run anyway**.
- **Linux:** make the file runnable (`chmod +x openCal-Installer-*.AppImage`) and open it.

The full guide is [docs/install.md](https://github.com/rcamacho11/opencal/blob/v{{VERSION}}/docs/install.md).

### Check a download

`SHA256SUMS` lists every file's checksum. On a Mac or Linux, run `shasum -a 256 -c SHA256SUMS --ignore-missing` in the folder with the download.
