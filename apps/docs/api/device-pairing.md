# Device Pairing API

Device pairing lets a device without a keyboard — a TV, a set-top box, the Android app — request access by showing a short code that the user approves on a phone or laptop.

## Flow

```
┌─────────────┐                                    ┌──────────────┐
│   Device    │                                    │   Backend    │
└──────┬──────┘                                    └──────┬───────┘
       │ 1. POST /api/auth/device/code                   │
       │    { deviceName, deviceType }                   │
       ├────────────────────────────────────────────────>│
       │ 2. { code: "A8F2K9", pairingUrl, expiresAt }    │
       │<────────────────────────────────────────────────┤
       │                                                  │
       │ Display: "Go to tv.example.com/pair,            │
       │           enter code A8F2K9"                    │
       │                                                  │
       │   User opens pairingUrl, signs in, approves     │
       │   → POST /api/auth/device/authorize             │
       │                                                  │
       │ 3. GET /api/auth/device/poll?code=A8F2K9        │
       │    (repeat every 3-5 seconds until decided)     │
       ├────────────────────────────────────────────────>│
       │ 4. { status: "authorized", token, expiresAt,     │
       │      user: { username, role } }                 │
       │<────────────────────────────────────────────────┤
```

Codes are six characters from an alphabet without look-alike glyphs (`O`/`0`, `I`/`1` are excluded) and expire after five minutes. Approval is single-use in the sense that a code is approved once — but see the polling caveat below: an authorized code stays pollable until it expires.

## `POST /api/auth/device/code`

Start a pairing request.

**Authentication**: none

**Request**:

```json
{ "deviceName": "Living Room TV", "deviceType": "tv" }
```

`deviceType` is one of `tv`, `tablet`, `phone`. `deviceName` is 1–100 characters.

**Response** `201 Created`:

```json
{
  "code": "A8F2K9",
  "expiresAt": "2026-06-20T18:30:00.000Z",
  "pairingUrl": "https://tv.example.com/pair?code=A8F2K9"
}
```

The pairing URL is built from the request's `Host` and `x-forwarded-proto` headers, so it is correct behind a reverse proxy as long as those headers are passed through.

## `GET /api/auth/device/validate?code={code}`

Check whether a code is still usable. This is a lightweight liveness check only — it never returns a token. Devices poll `/poll` (below) to collect the outcome and credential.

**Authentication**: none

| Status | Meaning |
|--------|---------|
| `200` | Still pending. Body: `{ "deviceName", "deviceType", "expiresAt" }` |
| `404` | No such code |
| `409` | Already authorized or denied. Body: `{ "error": "Code has already been authorized" }` |
| `410` | Expired |

There is no `status` field in the response — the HTTP status is the state. A `409` here means "already decided" (authorized or denied); to learn which — and to receive the token on approval — poll `/poll`, do not treat the `409` itself as success.

```bash
curl "http://localhost:3000/api/auth/device/validate?code=A8F2K9"
```

## `POST /api/auth/device/authorize`

Approve a code. This is what the `/pair` page calls after the user signs in.

**Authentication**: session cookie required. The approving user is recorded as `authorizedBy`.

**Request**:

```json
{ "code": "A8F2K9" }
```

**Response** `200 OK`: `{ "success": true }`. `404`, `409`, and `410` match the meanings above.

## `GET /api/auth/device/poll?code={code}`

Collect the pairing outcome. This is the endpoint a device polls every 3–5 seconds after requesting a code.

**Authentication**: none

**Response** `200 OK` (while the code exists):

```json
{ "status": "pending" }
```

| `status` | Meaning |
|----------|---------|
| `pending` | Waiting for approval — keep polling |
| `authorized` | Approved. Body also carries `token`, `expiresAt`, and `user` (see below) |
| `denied` | The user denied the request — stop |
| `expired` | The code expired (5 minutes) — stop and request a new code |

A successful poll returns:

```json
{
  "status": "authorized",
  "token": "<session-token>.<signature>",
  "expiresAt": 1750428800000,
  "user": { "username": "alice", "role": "admin" }
}
```

Notes:

- `token` is a signed Better-Auth session token (`<token>.<signature>`). Present it as the session credential for subsequent requests.
- `expiresAt` is **epoch milliseconds** (a number), unlike the ISO timestamp strings used elsewhere in this API.
- Unknown codes return `404`.

::: warning Each authorized poll mints a new session
Polling does not consume the code, so polling twice creates two sessions. Stop as soon as you receive `authorized` and discard the code.
:::

```bash
curl "http://localhost:3000/api/auth/device/poll?code=A8F2K9"
```

## Pairing UI

`/pair?code=A8F2K9` is the built-in screen. An unauthenticated visitor is redirected to sign-in and returned to the code afterwards. The page shows which device is asking and who is signed in before the user approves.

## Integrating a device

1. `POST /api/auth/device/code` and display the code and pairing URL.
2. Poll `GET /api/auth/device/poll?code={code}` every 3–5 seconds.
3. Stop when `status` is `authorized` (save `token` as your session credential), `denied`, or `expired`; back off on `5xx`.
4. Never poll `/poll` again after `authorized` — each authorized poll mints another session. (`GET /api/auth/device/validate` is only a liveness check: `200` pending, `409` already decided, `410` expired.)
