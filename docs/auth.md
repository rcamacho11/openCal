# Auth

Two separate questions:

1. **Calendar accounts.** How openCal gets permission to read, and later write, each service.
2. **Device access.** Who is allowed to change openCal's own settings.

## 1. Calendar accounts

Every account uses one of four methods. Details for each service are in [integrations.md](integrations.md).

| Method | Used for | Stored | Version |
|---|---|---|---|
| Share link | Proton, Google, iCloud, Outlook, any .ics URL | The link, encrypted | V1 |
| Password + 2FA (SRP) | Proton writes | Session tokens and the unlocked key material, encrypted. Never the password. | V2 |
| OAuth 2.0 | Google, Microsoft | Refresh token, encrypted | V4 |
| API token or app password | Notion (integration token), iCloud CalDAV (app-specific password), generic CalDAV | The token, encrypted | V4 |

### Signing in on a wall device

Typing passwords on a wall touchscreen is awkward, and there is no keyboard. The plan:

- **Share links (V1).** Paste from a laptop using an SSH tunnel to the device (see [deployment.md](deployment.md)), or later from the paired admin page.
- **OAuth (V4).** Use the provider's device code flow where it covers calendar scopes: the screen shows a short code and a URL, and you approve on your phone. Microsoft supports this flow. Google limits which scopes its device flow allows, so check that calendar scopes are covered before building on it. If they are not, use a normal redirect flow from the paired admin page on a phone or laptop.
- **Proton (V2).** Sign in from the paired admin page. The device does SRP itself, asks for the 2FA code, and keeps only the session. Proton may ask for a CAPTCHA on new sign-ins. Show it in the admin page and never try to bypass it.

### Token rules

- Ask for the smallest scope that does the job: read-only until writes ship.
- Refresh tokens are encrypted at rest (see [security.md](security.md)).
- If a token stops working, the source shows "Reconnect needed" and keeps its last events.
- Disconnecting an account deletes its tokens and revokes them with the provider where the provider allows it.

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
