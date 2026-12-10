# Security and privacy design

Peekaboo puts a camera in a child's room, so the design assumes the worst about everything except the family's own devices, **including our own server**.

## Goals

1. Only devices a parent approved can see or hear the baby screen, or control it.
2. The server, the hosting provider, and the TURN relay cannot see or hear anything, and cannot add a device to a family or impersonate one.
3. Nothing is recorded. The server stores the minimum needed to route messages.
4. All of this stays invisible to parents: scan the code on the baby screen, or open a link and wait for **Allow**.

## Device identity

- On setup, each device creates an ECDSA P-256 key pair with the Web Crypto API. The private key is **non-extractable**: page scripts can use it to sign but can never read it, and it never leaves the device (it is stored as an opaque `CryptoKey` in IndexedDB).
- A device's id is the SHA-256 fingerprint of its public key, so the server cannot substitute a different key under the same id.
- Separately, the server gives each device a random 256-bit access token in an `HttpOnly; Secure; SameSite=Strict` cookie (`__Host-` prefixed). Only its SHA-256 hash is stored. This token only says "this device may use the relay". It grants no ability to see video.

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

**What a malicious server could do:** refuse service, delay messages, or remove devices. **What it can't do:** make any device trust a key it did not verify, because the code's MAC key and the device signing keys never reach it.

## Calls

- Video, audio and the control channel are WebRTC, encrypted with DTLS-SRTP between the two devices. TURN relays only forward ciphertext.
- The DTLS certificate fingerprints are inside the SDP offer and answer, and **every offer and answer is signed** with the sending device's key. The receiver verifies the signature against the pinned key, the intended recipient, and a timestamp (±10 minutes), and rejects replays. A man in the middle, including the signaling server, therefore cannot insert itself into a call.
- A baby screen answers calls only from verified parent keys. Parent commands (mode, age, sounds, **Show me**, **Photo**) and baby status (sound and movement levels, battery) travel only inside the encrypted data channel. The server never sees them.
- The picture on the baby screen (the scenes only, never the camera) goes to watching parents as a second, low-rate video in the same encrypted call, so they can see what the baby sees.
- **Photos** are taken on the baby screen, re-encoded (which drops camera metadata such as location), and sent in pieces over the same encrypted data channel. They are stored only where the parent saves them; nothing is uploaded.
- Closing the parent's tab hangs up the call at once, so the baby screen's camera is not left streaming to a closed page.
- The baby screen shows a small green dot whenever a parent is watching.
- The parent's camera and microphone are requested only when they tap **Show me** or **Hold to talk**.

## Server hardening

- Strict Content Security Policy: `default-src 'none'`, scripts only from our own origin, no inline scripts, `frame-ancestors 'none'`. Styles come from our own origin plus a fresh random nonce per page load, used only by the dialog library's scroll lock. Fonts are self-hosted, so there are no third-party requests.
- HSTS, `nosniff`, `Referrer-Policy: no-referrer`, COOP/CORP same-origin, and a restrictive `Permissions-Policy`.
- CSRF and cross-site WebSocket hijacking protection: every POST and WebSocket upgrade must carry this site's `Origin`, on top of the `SameSite=Strict` cookie.
- All input is validated with strict schemas (unknown fields rejected), with size limits on bodies (16 KB) and WebSocket messages (64 KB). Rate limits apply per IP and per device.
- The relay forwards messages only between approved devices of the same family.
- Removing a device revokes its token and closes its connections at once. The removed device wipes its keys and stops its camera.
- **Delete family** erases everything the server holds about the family.
- The container runs read-only, non-root, with no Linux capabilities. Caddy access logs are disabled. coturn refuses to relay into private networks and uses short-lived per-device credentials.

## What the server stores

| Data | Why |
|---|---|
| Random family id | Group devices |
| Per device: public key, name, role, approved flag, created / last-seen time | Show the device list, route messages |
| Hash of each device's access token | Authenticate the relay connection |
| Endorsement signatures | Let devices verify each other |
| Pending invites: lookup id, MAC'd roster, inviting device, expiry | Pairing (deleted after use, cancel or expiry) |

No video, audio, images, baby details, IP addresses, emails or passwords.

## Residual risks

- **A compromised device** is a trusted device. Remove it from any other family device in **Settings**.
- **Someone standing at the baby screen** can open its panel and scan its code, and is then trusted, the same as anyone with physical access to an unlocked device. Every parent sees each device in **Settings** and can remove it. The code is hidden until the button is held, the panel closes by itself, and the code changes.
- **Someone who gets an invite link** within its 24 hours could ask to join, but a parent must still tap **Allow**, and the request shows the device's name.
- **Served code.** As with any web app, the code is served by the website. Someone who controls the server could ship malicious JavaScript to devices on their next load. Mitigations: a strict CSP, no third-party scripts, and a small dependency tree. A future native or packaged build with pinned code would remove this risk.
- **Clock skew** of more than 10 minutes between two devices makes calls fail closed, with an explanation shown.

## Reporting a vulnerability

Please report privately to the maintainer rather than opening a public issue.
