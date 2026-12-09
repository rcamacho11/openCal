# Security

openCal holds the keys to a family's calendars. The main job is to keep those keys on the device and out of every log, screen and error.

## What we protect

| Asset | Why it matters |
|---|---|
| Share links | Anyone holding one can read the calendar. Proton links include the decryption key. |
| Proton sessions and key passphrases (V1) | Full access to the Proton account, including mail, not only the calendar. |
| Proton passwords | Used only in memory during sign-in, never stored. |
| Wi-Fi passwords | Anyone holding one can join the home network. openCal uses it only in memory to join, and NetworkManager keeps it, readable by root only. |
| Outlook refresh tokens (V4) | Read and write access to every calendar on the Microsoft account. |
| iCloud app-specific passwords (V4) | Access to the iCloud account's calendars, contacts and reminders over CalDAV and CardDAV, not the whole Apple ID. Revoked at account.apple.com. |
| Outlook device codes (V4) | Finish someone's sign-in if used within 15 minutes. Kept in memory only, never logged or returned. |
| Imported .ics files | Private plans, stored in the data dir. |
| Event data | Private plans, places and notes. |
| The device | It sits on the home network. |

## Threats and responses

| Threat | Response |
|---|---|
| A link leaks through logs, errors or the UI | Links are write-only in the API, masked as "host (link hidden)", and never put in log lines or error text. httpx errors are re-raised without the URL, and httpx's own request logging, which prints full URLs, is limited to warnings. |
| Someone on the Wi-Fi changes settings or reads links | The server listens on `127.0.0.1` by default. LAN admin needs pairing (see [auth.md](auth.md)). |
| A stolen SD card | Secrets are encrypted at rest with a key file kept apart from the database. Full-disk encryption is documented as an option, and recommended when Proton sign-in is used, because a card holding both the database and the key file opens the Proton account. Signing out from openCal, or ending the session in Proton's settings, cuts it off. |
| A Proton password leaks | It is sent only to `127.0.0.1`, kept in memory for at most the 5 minute sign-in, then dropped. It is never stored, logged, returned or kept in browser storage, and the field is masked on screen. The API takes it as a secret type and validation errors never echo input. Tests check that it appears in no response, log line or database file. |
| A Wi-Fi password leaks | It is sent only to `127.0.0.1` and passed to `nmcli` on stdin, never on a command line where other users could see it in the process list. openCal never stores, logs or returns it, and `nmcli`'s error text is never passed on. NetworkManager saves it in `/etc/NetworkManager/system-connections`, mode `0600` and owned by root, so the wall can join again after a power cut. The field is masked unless Show is tapped. |
| The service user changes the network in other ways | A polkit rule (`deploy/pi/50-opencal-network.rules`) lets only members of the `opencal` group (the service user) switch the Wi-Fi radio on, scan, join and save Wi-Fi networks through NetworkManager. It gets no other root rights. |
| The service user changes the clock in other ways | A polkit rule (`deploy/pi/51-opencal-timezone.rules`) lets only the `opencal` group set the system time zone. It can't set the time or turn off time sync. The zone name is checked against the time zone database and can't start with `-`. |
| The location leaves the device | Town search runs on a list stored on the device. Set automatically is the only outside call: it sends the wall's internet address to ipapi.co, from its own HTTP client with no cookies kept, and the screen says so. Only the nearest town is kept. The address and the answer are never logged or stored. Picking a town by hand turns it off. |
| A USB stick carries something harmful | Sticks are mounted read-only with `nosuid`, `nodev` and `noexec`. openCal only reads `.ics` files up to 10 MB, never follows links, and only takes an opaque file id from the screen, never a path. A file is parsed like any other calendar file, and its text is shown as text. |
| The human check link is seen | Proton's `verify_url` holds a short-lived check token, not a sign-in. It is only shown as a QR code drawn on the device, or opened in Proton's own window, never as text, never logged or stored, and it stops working when the 5 minute sign-in ends. |
| A card made by the installer is lost before its first boot | The setup file on the boot partition holds the Wi-Fi password and the calendar sign-ins in plain text until the wall first starts, because the wall has no key yet to decrypt them with. First boot moves it to `/var/lib/opencal` (mode `0600`) and wipes the copy on the boot partition, and the server encrypts the secrets and wipes its copy when it starts. Until then the card should be kept like a written-down password. Signing out from openCal, or in the service's own settings, cuts a sign-in off. |
| The installer leaks a secret on the computer | The Wi-Fi password stays in the installer's core, in memory that is wiped when it is dropped, and never goes back to the page. To check it, the core joins the network for a moment: on Linux it goes to `nmcli` on stdin, on a Mac to CoreWLAN, and on Windows into a temporary Wi-Fi profile file in the person's own temp folder, deleted as soon as `netsh` has read it, with the profile removed after the check. Sign-ins are made in the sign-in helper, which listens only on `127.0.0.1` with its data in a temporary folder deleted on exit. Only the core can read them back, through `GET /api/setup/export` with a one-time token that is never shown to the page. The card writer, which runs as admin on Windows and Linux and opens only the card with admin rights on a Mac (through `authopen`), gets the setup file over a local connection with its own one-time token, which is in a file only that user can read, never on a command line. The writer checks again that the card is removable before writing. |
| Proton's private API changes or blocks openCal | Sign-in is opt-in and experimental. Its sources keep their last events, the account shows "Reconnect needed", and other sources are not affected. |
| A bad write damages a calendar | Writing is off per calendar until the admin turns it on. Each write is checked against the source and sent once. Local events are only replaced by the following sync. |
| Malicious event text (XSS) | Event fields are rendered as text, never HTML. A strict Content Security Policy allows no inline scripts in the built app. |
| A compromised calendar feed (huge or malformed) | Downloads are capped at 10 MB with a 30-second timeout. Parse errors are caught per source. |
| Server-side request forgery through the admin URL field | Only `https`, `http` and `webcal` are accepted. Private and loopback addresses are blocked unless allowed in settings. |
| Supply chain | Dependencies are pinned, the list is kept small, and `pip-audit` and `npm audit` run in CI. |
| Out-of-date device | Updates take one command, and the release notes call out security fixes. |

## Secrets at rest

- `secret` and `remote_ref` columns are encrypted with Fernet from `cryptography`.
- The key lives in `$OPENCAL_DATA_DIR/secret.key`, created on first run with mode `0600` and owned by the service user.
- The server creates the key when it starts, before any secret is stored. The file is created with its mode already set, so it is never readable by others, even for a moment.
- If the key file's permissions were loosened, the server sets them back to `0600` on the next start.
- `backend/opencal/secrets.py` does the work. A wrong key, a changed value or a broken key file raises `SecretError` with a plain message. The message never includes the key, the secret or the stored value.
- Imported `.ics` files are saved with mode `0600`.
- The backup command never exports secrets.
- Losing the key means reconnecting the accounts, but no calendar data is lost.

## Logging

- Log levels: info for each sync summary, warning for failures (with a safe message), error for bugs.
- An unexpected error is logged with its type and stack frames only, never its message, because a library's message can quote a share link.
- Never log URLs, passwords, tokens, sessions, request headers or event content.
- Logs go to the systemd journal, which rotates them automatically.

## Reporting a vulnerability

Until there is a security contact, report issues privately to the maintainer rather than in a public issue. Add a `SECURITY.md` with a contact before the first public release.
