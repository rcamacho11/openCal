# Auth

Two separate questions:

1. **Calendar accounts.** How openCal gets permission to read, and later write, each service.
2. **Device access.** Who is allowed to change openCal's own settings.

## 1. Calendar accounts

Every account uses one of four methods. Details for each service are in [integrations.md](integrations.md).

| Method | Used for | Stored | Version |
|---|---|---|---|
| Share link | Proton (paid plans), Google, iCloud, Outlook, any .ics URL | The link, encrypted | V1 |
| File import | An exported .ics file from any service | The file, in the data dir | V1 |
| Password + 2FA (SRP) | Proton reading and writing, on any plan | Session tokens and the key passphrase, encrypted. Never the password. | V1 |
| OAuth 2.0 | Google, Microsoft | Refresh token, encrypted | V4 |
| API token or app password | Notion (integration token), iCloud CalDAV (app-specific password), generic CalDAV | The token, encrypted | V4 |

### Signing in on a wall device

Typing passwords on a wall touchscreen is awkward, and there is no keyboard. The plan:

- **Share links and files (V1).** Paste or upload from a laptop using an SSH tunnel to the device (see [deployment.md](deployment.md)), or later from the paired admin page. A link can also be typed on the wall with the on-screen keyboard.
- **OAuth (V4).** Use the provider's device code flow where it covers calendar scopes: the screen shows a short code and a URL, and you approve on your phone. Microsoft supports this flow. Google limits which scopes its device flow allows, so check that calendar scopes are covered before building on it. If they are not, use a normal redirect flow from the paired admin page on a phone or laptop.
- **Proton (V1).** Sign in on the wall with the on-screen keyboard, or through the SSH tunnel. The password field is masked. The device does SRP itself, asks for the 2FA code, unlocks the keys, then forgets the password and keeps only the session and key passphrase, encrypted. A pending sign-in expires after 5 minutes. Proton may ask for a human check on new sign-ins. Proton's CAPTCHA page refuses to load inside openCal, so the wall shows it as a QR code for a phone (or, off the kiosk, opens it in its own window), the person solves it there, and openCal signs in again with Proton's token. It never tries to bypass the check. Once LAN admin exists (V2), signing in from the paired admin page works too. The flow is page 7 of `diagrams/opencal.drawio`.

### Token rules

- Ask for the smallest scope that does the job. Writes happen only for sources the admin marked writable.
- Refresh tokens are encrypted at rest (see [security.md](security.md)).
- If a token or Proton session stops working and can't be refreshed, the account shows "Reconnect needed" and its sources keep their last events.
- Disconnecting an account deletes its tokens and revokes them with the provider where the provider allows it. For Proton, that means logging the session out.

## 2. Device access

| Mode | Who can change settings | Version |
|---|---|---|
| Local only (default) | Only the screen itself, since the server listens on `127.0.0.1` | V1 |
| LAN admin with pairing | A phone or laptop that has entered the 6-digit code shown on the wall | V2 |

LAN admin pairing:

1. In Settings, tap "Manage from phone". The server starts listening on the LAN and shows a QR code with a one-time 6-digit code that expires in 5 minutes.
2. The phone opens the admin page and enters the code. The server issues a long random session token in an `HttpOnly`, `SameSite=Strict` cookie.
3. Paired devices are listed on the wall and can be removed there.
4. Read-only screen endpoints may stay open on the LAN. Admin endpoints always need a paired session.
5. Pairing attempts are rate-limited, with 5 tries per code.

There are no user accounts or passwords for openCal itself.
