# Security and privacy design

Peekaboo puts a camera in a child's room, so the design assumes the worst about everything except the family's own devices, **including our own server**.

## Goals

1. Only devices a parent approved can see or hear the baby screen, or control it.
2. The server, the hosting provider, and the TURN relay cannot see or hear anything, and cannot add a device to a family or impersonate one.
3. Nothing is recorded. The server stores the minimum needed to route messages.
4. All of this stays invisible to parents: scan a code, tap **Allow**.

## Device identity

- On setup, each device creates an ECDSA P-256 key pair with the Web Crypto API. The private key is **non-extractable**: page scripts can use it to sign but can never read it, and it never leaves the device (it is stored as an opaque `CryptoKey` in IndexedDB).
- A device's id is the SHA-256 fingerprint of its public key, so the server cannot substitute a different key under the same id.
- Separately, the server gives each device a random 256-bit access token in an `HttpOnly; Secure; SameSite=Strict` cookie (`__Host-` prefixed). Only its SHA-256 hash is stored. This token only says "this device may use the relay". It grants no ability to see video.

## Pairing (adding a device)

1. A parent device creates a random 60-bit code (shown as a QR code and as `XXXX-XXXX-XXXX`). From the code it derives, with HKDF-SHA-256:
   - a **lookup id**, the only thing sent to the server;
   - a **MAC key**, which never leaves the two devices.
2. The parent device uploads its list of trusted family keys (the *roster*), authenticated with the MAC key.
3. The new device opens the link. The code travels in the URL **fragment** (`/pair#CODE`), which browsers never send to servers, and is removed from the address bar and history straight away. The new device checks the roster's MAC, so a tampered roster is rejected. It then creates its own key and sends its public key with a MAC over it.
4. The parent device checks that MAC, which proves the new key belongs to whoever holds the code, and then asks the parent: "*Nursery tablet* wants to join. Allow?" On **Allow** it signs an **endorsement** of the new key.
5. Every device works out trust locally. A key is trusted only if it came in a MAC-verified roster or is endorsed by a parent key it already trusts. Trusted keys are pinned on the device.

Codes expire after 10 minutes, work once, are burned after 5 look-ups, and invite endpoints are rate-limited per IP. Unapproved devices can't send or receive signaling, and are deleted after 24 hours.

**What a malicious server could do:** refuse service, delay messages, or remove devices. **What it can't do:** make any device trust a key it did not verify, because the code's MAC key and the device signing keys never reach it.

## Calls

- Video, audio and the control channel are WebRTC, encrypted with DTLS-SRTP between the two devices. TURN relays only forward ciphertext.
- The DTLS certificate fingerprints are inside the SDP offer and answer, and **every offer and answer is signed** with the sending device's key. The receiver verifies the signature against the pinned key, the intended recipient, and a timestamp (±10 minutes), and rejects replays. A man in the middle, including the signaling server, therefore cannot insert itself into a call.
- A baby screen answers calls only from verified parent keys. Parent commands (mode, age, sounds, **Show me**) and baby status (sound and movement levels, battery) travel only inside the encrypted data channel. The server never sees them.
- The baby screen shows a small green dot whenever a parent is watching.
- The parent's camera and microphone are requested only when they tap **Show me** or **Hold to talk**.

## Server hardening

- Strict Content Security Policy: `default-src 'none'`, scripts and styles only from our own origin, no inline code, `frame-ancestors 'none'`. Fonts are self-hosted, so there are no third-party requests.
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
| Pending invites: lookup id, MAC'd roster, expiry | Pairing (deleted after use or expiry) |

No video, audio, images, baby details, IP addresses, emails or passwords.

## Residual risks

- **A compromised parent device** is a trusted device. Remove it from another parent device in **Settings**.
- **Someone who sees the QR code** within its 10 minutes could ask to join, but a parent must still tap **Allow**, and the request shows the device's name.
- **Served code.** As with any web app, the code is served by the website. Someone who controls the server could ship malicious JavaScript to devices on their next load. Mitigations: a strict CSP, no third-party scripts, and a small dependency tree. A future native or packaged build with pinned code would remove this risk.
- **Clock skew** of more than 10 minutes between two devices makes calls fail closed, with an explanation shown.

## Reporting a vulnerability

Please report privately to the maintainer rather than opening a public issue.
