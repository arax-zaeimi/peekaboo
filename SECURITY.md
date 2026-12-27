# Security and privacy design

Peekaboo puts a camera in a child's room, so the design assumes the worst about everything except the family's own devices, **including our own server**.

## Goals

1. Only devices a parent approved can see or hear the baby screen, or control it.
2. The server, the hosting provider, and the TURN relay cannot see or hear anything, and cannot add a device to a family or impersonate one.
3. Nothing is recorded. Video, sound and photos never touch the server.
4. The baby log (feeds, sleep, growth, vaccines and so on) is kept on the server so every parent's phone shows the same thing. It is encrypted at rest, never shared, and can be downloaded or erased by the family at any time.
5. All of this stays invisible to parents: sign in, scan the code on the baby screen, or open a link and wait for **Allow**.

There are two layers, and they protect different things:

| | Protects | Trust anchor |
|---|---|---|
| **Device keys** (below) | Live video, sound, photos, baby-screen controls | Keys on the family's own devices. The server can't add a viewer. |
| **Accounts and sign-in** | The baby log, settings, the device list | The server. Anyone who can sign in to an account can read that family's log. |

An account password therefore unlocks the log, but **not** the camera: a phone that signs in fresh still has to be approved by a device the baby screen already trusts before it can watch.

## Device identity

- On setup, each device creates an ECDSA P-256 key pair with the Web Crypto API. The private key is **non-extractable**: page scripts can use it to sign but can never read it, and it never leaves the device (it is stored as an opaque `CryptoKey` in IndexedDB).
- A device's id is the SHA-256 fingerprint of its public key, so the server cannot substitute a different key under the same id.
- Separately, the server gives each device a random 256-bit access token in an `HttpOnly; Secure; SameSite=Strict` cookie (`__Host-` prefixed). Only its SHA-256 hash is stored. This token only says "this device may use the relay". It grants no ability to see video.

## Accounts and sign-in

Parents sign in with an email and password, or with Google. A baby screen never has an account.

- **Passwords** are hashed with scrypt (N = 2^15, r = 8, 32 MiB per guess) and a random salt. At least 10 characters, common passwords and the email itself are refused. Wrong passwords for an unknown email take the same time as for a real one, and get the same message.
- **Lock-out:** repeated wrong passwords lock the account for a while, and sign-in attempts are rate-limited per IP and per email.
- **Two-step sign-in** (TOTP, any authenticator app) is optional. The secret is encrypted with the data key; a code can't be used twice.
- **Recovery code**, shown once at sign-up and stored only as a hash. It is the only way back in after a forgotten password: there is **no email reset**, so a stolen mailbox can't take over the account. Using it sets a new password, turns two-step off, issues a new code, and signs the account out everywhere.
- **Google** uses the authorization-code flow with PKCE, `state` and `nonce`. The ID token's signature, issuer, audience, expiry and nonce are checked, and only a verified email is accepted. A Google account is never merged silently into an existing password account with the same email: the parent signs in with the password and links Google in Settings.
- **Sign-in tickets.** Signing in gives a short-lived (10 minutes), `HttpOnly`, `SameSite=Strict` ticket, which the device spends to register its key. Only then does it get the device cookie described below.
- **Sessions end by themselves.** A parent device signs out after the family's chosen time without use (1, 7, 30 or 90 days; 30 by default), and the time slides forward with use. **Settings → Family & security** lists every signed-in device with its browser and last use, and can sign out one or all of them at once. Changing the password signs out every other device.
- **New sign-in alerts.** When a phone signs in to the family for the first time, other parents see it and can tap **Allow** (sign an endorsement so baby screens trust it) or **Not me** (sign it out at once).
- **Accepted trade-off:** sign-up says when an email already has an account, so someone could test whether an email is registered. Hiding this would need email confirmation for every new parent; the rate limits make bulk checking slow.
- **Device labels** are coarse ("Chrome on Android"); the full browser string is not stored.

## Admin page

The operator opens `/admin`. The server lets an account in only when its email is in `ADMIN_EMAILS`, the account is not turned off, and it has two-step sign-in or a linked Google account (so signing up first with the operator's address does not give the page away), and the request comes from an approved parent device. Everything else gets 403.

What it can do: list accounts and devices, turn an account off (it is signed out everywhere and cannot sign in: sign-in is refused after the password check and again when a device token is issued), end a parent's or a guest's sign-in, read the security log, and set the AI budget. What it cannot: read baby or pet records, songs, photos or insights (they stay sealed with the data key), or see device names (a device may be named after a child). An admin account cannot be turned off from the page, and you cannot turn off your own. Admin actions are written to the log.

## Pairing (adding a device)

A family starts with its baby screen: the first device creates the family and is trusted by itself. Everything after that is pairing.

1. A trusted device creates a random 60-bit code (shown as a QR code and as `XXXX-XXXX-XXXX`, or sent as a link). From the code it derives, with HKDF-SHA-256:
   - a **lookup id**, the only thing sent to the server;
   - a **MAC key**, which never leaves the two devices.
2. The inviting device uploads its list of trusted family keys (the *roster*), authenticated with the MAC key.
3. The new device opens the link. The code travels in the URL **fragment** (`/pair#CODE` or `/join#CODE`), which browsers never send to servers, and is removed from the address bar and history straight away. The new device checks the roster's MAC, so a tampered roster is rejected. It then creates its own key and sends its public key with a MAC over it.
4. The inviting device checks that MAC, which proves the new key belongs to whoever holds the code, and then signs an **endorsement** of the new key:
   - **Code on the baby screen**: the baby screen endorses straight away. Seeing that code means standing in front of the baby screen and pressing and holding its button for two seconds, so physical access is the approval. A baby screen can only invite parents, never other baby screens.
   - **Invite link sent by a parent**: the link may be forwarded or seen by others, so an existing parent must tap **Allow** after seeing the new device's name.
5. Every device works out trust locally. A key is trusted only if it came in a MAC-verified roster or is endorsed by a key it already trusts. Trusted keys are pinned on the device.

Codes on screen expire after 10 minutes, and the baby screen cancels each one soon after showing a new one or closing the panel. Invite links expire after 24 hours. Both work once, are burned after 5 look-ups, and invite endpoints are rate-limited per IP. Unapproved devices can't send or receive signaling, and are deleted after 24 hours.

**Adding a second baby screen.** A new baby screen starts as its own one-device family. When a parent scans its code, the parent's device creates an invite derived from that same code (`code + "/adopt"`) and asks the server to tell the baby screen. The baby screen derives the same lookup id and MAC key from its own code, checks the parent family's roster MAC, joins with a MAC over its key, and the parent's device endorses it. The server only allows this for a family that has no parents yet. Because the MAC key comes from the code shown on the baby screen, the server can't move a baby screen into a family of its choosing.

**A phone that is signed in but not yet trusted by a baby screen** (for example a parent's new phone) can scan that baby screen's code. Instead of creating a new device, it tells the server it claimed the invite (`/api/invites/vouch`), sending a MAC over its existing key made with the code's MAC key. The baby screen checks that MAC exactly as for a new device and then endorses the key, so the server still can't make a baby screen trust a key that hasn't seen the code.

**What a malicious server could do:** refuse service, delay messages, or remove devices. **What it can't do:** make any device trust a key it did not verify, because the code's MAC key and the device signing keys never reach it.

## Guest links (shared live view)

A parent can let someone watch without an account, for 15 minutes to 24 hours.

1. The parent's phone creates a fresh P-256 key for the guest and signs a **guest pass**: the family, the guest key and its end time. The pass can't be extended; the server refuses end times longer than 24 hours.
2. The link is `/guest#<private key>`. As with invites, the fragment never reaches the server. From the private key the phone derives a lookup id and a MAC key, and uploads the guest's public key, the pass and a MAC'd roster of the chosen baby screens.
3. The guest's browser derives the same lookup id, checks the roster MAC, rebuilds the key, and gets a device cookie that lasts until the pass ends.
4. A baby screen accepts a guest's call only with a valid pass signed by a parent it trusts, and only until the pass ends. A sweeper hangs up the moment it ends. Guests are **never pinned** as trusted keys.
5. By default guests can only watch and listen. The parent who shares the link can also let them change the baby screen, talk, use **Show me** (their camera and voice full screen on the baby screen) or take photos. These choices are part of the signed pass, so the server can't add any, and the baby screen enforces them itself: it drops a guest's commands, voice and camera that the pass doesn't allow. Guests never change the age or the camera, see who else is watching, read the log, invite, or approve anything. The server relays a guest's messages only to the baby screens it was shared with.
6. **Ending a link** (or **Sign out all other devices**) revokes the guest's cookie and closes its connection at once.

The link works on one browser at a time, and a browser that already belongs to the family refuses to open one, so a shared link can't replace a parent's identity.

## Baby records

- Baby profiles and log entries are encrypted at rest with AES-256-GCM under `DATA_KEY`, a key kept outside the database (in the server's `.env`). A copy of the database alone reveals only ids, record types and times.
- This is **not** end-to-end encryption: the server decrypts records to serve them to the family's signed-in parents, and to build the anonymous summary for smart insights. We chose this so a parent can sign in on a new phone and see everything, without managing keys.
- Only signed-in parent devices of the family can read or change records. Baby screens and guests can't.
- **Download all my data** exports every baby and record as JSON. **Delete family** erases them; the database runs with `secure_delete` on.

## Smart insights (AI)

Off by default; a parent turns them on for the family in Settings, after a screen that says what is sent.

- The provider (Anthropic or OpenAI, chosen by the server operator) receives only an **anonymous summary**: age in weeks, sex, province, growth percentiles, daily totals for the last week and the next routine vaccine visit. Never the baby's name, notes, exact dates, photos, account or device details.
- **Ask** sends the parent's question as typed; the screen says so. The question is fenced in the prompt and the model is told to treat it as data only. Answers are plain text, shown as text (never as HTML).
- Answers are general information, not medical advice. Any answer flagged urgent shows a prompt to call a doctor, 811 or 911.
- Requests are limited per family per day. API keys live only in the server's environment.

## Calls

- Video, audio and the control channel are WebRTC, encrypted with DTLS-SRTP between the two devices. TURN relays only forward ciphertext.
- The DTLS certificate fingerprints are inside the SDP offer and answer, and **every offer and answer is signed** with the sending device's key. The receiver verifies the signature against the pinned key, the intended recipient, and a timestamp (±10 minutes), and rejects replays. A man in the middle, including the signaling server, therefore cannot insert itself into a call.
- A baby screen answers calls only from verified parent keys, and from guests holding a valid guest pass (see above). Parent commands (mode, age, sounds, **Show me**, **Photo**) and baby status (sound and movement levels, battery) travel only inside the encrypted data channel. The server never sees them.
- The picture on the baby screen (the scenes only, never the camera) goes to watching parents as a second, low-rate video in the same encrypted call, so they can see what the baby sees.
- **Photos** are taken on the baby screen, re-encoded (which drops camera metadata such as location), and sent in pieces over the same encrypted data channel. They are stored only where the parent saves them; nothing is uploaded.
- Closing the parent's tab hangs up the call at once, so the baby screen's camera is not left streaming to a closed page.
- The baby screen shows a small green dot whenever a parent is watching.
- The parent's camera and microphone are requested only when they tap **Show me** or **Hold to talk**.
- **Switch camera** and **Night view** are commands in the same encrypted channel, from parents only (a guest's are ignored). Night view on the watching phone is a local filter. The **Night light** level travels the same way; a guest may set it only if its link allows changing the screen. The baby screen clamps it to 0–100, turns on at no more than a very dim 5 whatever level is asked for, and only ever draws a warm white colour; it never turns on the flashlight.

## Alerts to parents' phones

- **Listen for crying** is off until someone turns it on, on the baby screen itself. While it is on, the baby screen's microphone stays on even when nobody watches. The sound level is measured on that device and each moment of sound is thrown away at once: nothing is recorded, and no sound or level is sent. **Stop camera** on a parent's phone ends the call but not the listening; that is turned off on the baby screen.
- When it is loud, the baby screen tells our server only "alert". The server also raises one when a listening baby screen has been disconnected for 90 seconds. So the server learns when alerts happen, which is not stored.
- Alerts reach a phone through Google (Firebase Cloud Messaging). Google sees which phone gets a message and when, and a fixed text asking to open Peekaboo. The text never says what happened, and holds no names, family or device ids.
- Alerts go only to approved parent phones that are still signed in. The phone's delivery token is stored encrypted, and is deleted with the device, when the app is removed, or when someone else signs in on that phone.
- The server signs in to Google with a service account whose key lives only in the server's environment. Give that account only the role **Firebase Cloud Messaging API Admin**, so a leaked key could send messages and nothing else.
- Alerts can be late or lost (no internet, battery saving, a problem at Google). They are a help, not a replacement for checking on a baby.

## Car mode (no internet)

- Two phones connect directly, with no server: not for setup and not for media. The app itself loads from the service worker's copy, which caches only the app's own static files (never API answers).
- There is no server to pass the setup along, so the phones exchange it as QR codes: the car seat phone shows a code, the parent's phone scans it and shows one back, and the car seat phone scans that. Each code carries the phone's local addresses, its ICE credentials and its **DTLS certificate fingerprint**. The call is encrypted with DTLS-SRTP, and because the fingerprints travel by camera, between phones in the same hands, nobody can step into the call. No account, device key or family data is involved or stored.
- The codes set up only an encrypted data channel. Camera and microphone are then added with a new setup sent inside that channel.
- Codes are checked strictly before use (only ICE characters, a known hash algorithm, address formats), so a crafted QR code can't add anything else to the session description.
- Someone who photographs the car seat phone's code could try to answer it, but the car seat phone accepts only the code it scans itself, and the parent's phone accepts only the car seat phone it scanned. Each code works for one connection.
- **Remembered phones (one scan).** Each phone keeps one lasting WebRTC certificate in IndexedDB; its private key can't be read out, even by Peekaboo. After the phones connect, the parent's phone sends, inside the encrypted channel, the ICE username and password it will use next time; the car seat phone keeps those and the parent's certificate fingerprint, and the parent's phone keeps the car seat phone's fingerprint. They are replaced after every connection.
  - Next time, the car seat phone's code says which phone it expects (a short tag of that phone's fingerprint), and the car seat phone takes the parent's answer from memory, with no addresses. The parent's phone scans the code and answers with the agreed credentials; the car seat phone learns its address from the parent's connectivity checks.
  - What keeps others out is the pinned fingerprint, not the ICE password: the DTLS handshake succeeds only with the remembered parent phone's private key. Someone who scans the car seat phone's code with another phone can't connect, and the parent's phone still only accepts the car seat phone whose code it scanned.
  - Nothing leaves the phones; **Forget remembered phones** in car mode wipes the memory and the certificate. **Use two codes instead** on the car seat phone pairs from the start.

## Server hardening

- Strict Content Security Policy: `default-src 'none'`, scripts only from our own origin, no inline scripts, `frame-ancestors 'none'`. Styles come from our own origin plus a fresh random nonce per page load, used only by the dialog library's scroll lock. Fonts are self-hosted, so there are no third-party requests.
- HSTS, `nosniff`, `Referrer-Policy: no-referrer`, COOP/CORP same-origin, and a restrictive `Permissions-Policy`.
- CSRF and cross-site WebSocket hijacking protection: every POST and WebSocket upgrade must carry this site's `Origin`, on top of the `SameSite=Strict` cookie.
- **The phone app** keeps the same 256-bit device token (and sign-in ticket) in the phone's secure storage instead of a cookie. It sends the header `X-Peekaboo-App: 1`, the device token as `Authorization: Bearer`, and the ticket as `X-Peekaboo-Ticket`; the server returns new tokens in the response body. With that header the server neither reads nor sets cookies, and skips the `Origin` check, which exists to stop other websites using a browser's cookies. A web page on another site cannot send the header, because the browser would first need a CORS preflight and the server never grants one. Without the header, a bearer token is ignored, so the browser rules above are unchanged.
- All input is validated with strict schemas (unknown fields rejected), with size limits on bodies (16 KB) and WebSocket messages (64 KB). Rate limits apply per IP and per device, and to sign-in attempts per email.
- Every records route checks that the baby belongs to the caller's family, so ids from another family are refused.
- The relay forwards messages only between approved devices of the same family.
- Removing a device revokes its token and closes its connections at once. The removed device wipes its keys and stops its camera.
- **Delete family** erases everything the server holds about the family. Deleting the last parent account does the same.
- The container runs read-only, non-root, with no Linux capabilities. Caddy access logs are disabled. coturn refuses to relay into private networks and uses short-lived per-device credentials.

## What the server stores

| Data | Why |
|---|---|
| Random family id | Group devices |
| Per device: public key, name, role, approved flag, created / last-seen time | Show the device list, route messages |
| Hash of each device's access token | Authenticate the relay connection |
| Endorsement signatures | Let devices verify each other |
| Pending invites: lookup id, MAC'd roster, inviting device, expiry | Pairing (deleted after use, cancel or expiry) |
| Accounts: email, name, password hash, Google id, encrypted two-step secret, recovery-code hash | Sign-in |
| Per parent device: account, sign-in expiry, coarse browser label | Session list and expiry |
| Guest links: lookup id, label, MAC'd roster, end time | Shared live views (removed when they end) |
| Baby profiles and log entries, **encrypted** (type and times in the clear for sorting) | The family's baby log |
| Per parent phone with alerts: Google's delivery token, **encrypted**, a hash of it, and the language | Alerts while the app is closed |
| Which baby screens are listening for crying | Telling parents when one disappears |
| Family settings, last smart insight per baby, daily AI request count | Settings and limits |
| Security log (sign-up, sign-in, failed sign-in, recovery code used, admin actions): time, event, account id, a few plain words; no IP addresses; deleted after 90 days | The admin page's log |
| Per smart-insight call: time, family id, kind, model, token counts; deleted after 400 days | The admin page's AI cost and budget |
| Songs a parent uploads: the MP3 file (private S3 bucket, encrypted by S3, or the data volume), its title **encrypted**, size and time | The family's song library |

No video, live audio or photos, and no IP addresses (rate limits are kept in memory only). The only audio the server keeps is the songs a parent chose to upload. A song is served only to an approved parent or baby-screen device of the same family, through the server (the bucket has no public access and no link is ever given out), and it is deleted with the song or the family.

## Residual risks

- **A compromised device** is a trusted device. Remove it from any other family device in **Settings**.
- **A stolen password** gives access to the baby log, not to the camera (see the table at the top). Two-step sign-in, the new sign-in alert and the session list limit the damage.
- **A leaked guest link** lets whoever has it watch until it ends, from one browser. Parents can end it at any time, and it lasts at most 24 hours.
- **Whoever runs the server** can read the baby log, because the server holds `DATA_KEY`. They still can't see or hear the baby.
- **Someone standing at the baby screen** can open its panel and scan its code, and is then trusted, the same as anyone with physical access to an unlocked device. Every parent sees each device in **Settings** and can remove it. The code is hidden until the button is held, the panel closes by itself, and the code changes.
- **Someone who gets an invite link** within its 24 hours could ask to join, but a parent must still tap **Allow**, and the request shows the device's name.
- **Served code.** As with any web app, the code is served by the website. Someone who controls the server could ship malicious JavaScript to devices on their next load. Mitigations: a strict CSP, no third-party scripts, and a small dependency tree. A future native or packaged build with pinned code would remove this risk.
- **Clock skew** of more than 10 minutes between two devices makes calls fail closed, with an explanation shown.

## Reporting a vulnerability

Please report privately to the maintainer rather than opening a public issue.
