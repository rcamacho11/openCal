# Security

openCal holds the keys to a family's calendars. The main job is to keep those keys on the device and out of every log, screen and error.

## What we protect

| Asset | Why it matters |
|---|---|
| Share links | Anyone holding one can read the calendar. Proton links include the decryption key. |
| OAuth refresh tokens and Proton sessions (V2+) | Full access to the calendar, and possibly more. |
| Event data | Private plans, places and notes. |
| The device | It sits on the home network. |

## Threats and responses

| Threat | Response |
|---|---|
| A link leaks through logs, errors or the UI | Links are write-only in the API, masked as "host (link hidden)", and never put in log lines or error text. httpx errors are re-raised without the URL, and httpx's own request logging, which prints full URLs, is limited to warnings. |
| Someone on the Wi-Fi changes settings or reads links | The server listens on `127.0.0.1` by default. LAN admin needs pairing (see [auth.md](auth.md)). |
| A stolen SD card | Secrets are encrypted at rest with a key file kept apart from the database. Full-disk encryption is documented as an option. |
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
- The backup command never exports secrets.
- Losing the key means reconnecting the accounts, but no calendar data is lost.

## Logging

- Log levels: info for each sync summary, warning for failures (with a safe message), error for bugs.
- Never log URLs, tokens, request headers or event content.
- Logs go to the systemd journal, which rotates them automatically.

## Reporting a vulnerability

Until there is a security contact, report issues privately to the maintainer rather than in a public issue. Add a `SECURITY.md` with a contact before the first public release.
