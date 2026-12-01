# Security

openCal holds the keys to a family's calendars. The main job is to keep those keys on the device and out of every log, screen and error.

## What we protect

| Asset | Why it matters |
|---|---|
| Share links | Anyone holding one can read the calendar. Proton links include the decryption key. |
| Proton sessions and key passphrases (V1) | Full access to the Proton account, including mail, not only the calendar. |
| Proton passwords | Used only in memory during sign-in, never stored. |
| OAuth refresh tokens (V4) | Full access to the calendar, and possibly more. |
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
