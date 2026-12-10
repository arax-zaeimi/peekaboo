# Peekaboo

A private baby monitor and a calm, age-right screen for babies, made for busy parents who are not technical.

- **Baby screen**: any spare tablet or phone, facing the baby. It shows pictures and sounds picked for the baby's age and sends its camera and microphone to the parents.
- **Parent devices**: phone or computer. Watch and listen live, get alerts when the baby cries, control the baby screen, talk to the baby, and tap **Show me** to appear full screen on the baby screen (a two-way video call).

The app speaks English and Persian (فارسی). A new device asks which one on first open, and it can be changed any time in Settings (parents) or the grown-up panel (baby screen). The words spoken by the baby scenes stay in English.

Video, sound and controls go directly between the family's own devices, encrypted end to end. The server only introduces devices to each other. See [SECURITY.md](SECURITY.md).

## How families use it

1. **Baby screen first.** On the tablet that will face the baby, open the site, tap **This is the baby's screen**, give it a name and the baby's age, and tap **Start**. That's the whole sign-up: no email, no password. Pictures start straight away.
2. **Connect a phone.** Press and hold the round QR button in the top corner of the baby screen for about two seconds (a baby's quick taps do nothing). The grown-up panel opens with a QR code. Point the phone's camera at it and tap the link: the phone joins and goes live. No **Allow** step is needed, because the code was on the baby screen itself. The code changes every few minutes; the panel closes by itself after 3 minutes and the pictures continue.
3. **Watch.** The phone opens the live view: video and sound, crying alerts, **Hold to talk**, **Show me** (the parent appears full screen on the baby screen), **Photo**, and the baby screen's controls (play, rest, sleep, age, screen time). A small box in the corner of the video shows what the baby screen is showing right now; drag it to any corner, or close it with ×.

**More parents.** Either scan the baby screen's code again from the other phone, or tap **Invite a parent** on a parent's home screen and send the link (it works for 24 hours, once). The new parent opens it, names their phone, and an existing parent taps **Allow**. Every parent can watch at the same time; each sees who else is watching.

**Coming back.** Closing the tab ends the call. Opening Peekaboo again goes straight back to the live view of the baby screen watched last. If the connection drops (lock screen, Wi-Fi change), it reconnects by itself.

**Photos.** Tap **Photo** while watching. The baby screen takes a full-resolution still from its camera and sends it over the encrypted call; tap **Download** or **Share**. Photos are kept only on the parent's phone and never pass through the server.

**A second baby screen.** Start it like the first one, then on a parent's phone tap **+ Baby screen** and scan its code. It moves into the family.

QR codes are read on the device itself (with [jsQR](https://github.com/cozmo/jsQR)); camera frames never leave it.

## What the baby sees

Each age stage has at least 12 scenes, and the screen changes scene by itself every few minutes. A parent can also pick a scene from the watch screen.

| Age | Approach | Examples |
|---|---|---|
| 0–3 months | High-contrast black and white, slow movement | Bullseye, spiral, crib mobile, black and white friends, sunburst |
| 3–6 months | Black, white and red; slow objects to follow | Red ball, caterpillar, swinging ball, beating heart |
| 6–12 months | Bold colour; tap and something happens | Peekaboo, balloons, bath ducks, starry night, xylophone |
| 12–24 months | Names and sounds | Animals (50), things that go, food, around the house, old barn, where is my nose? |
| 2–3 years | Shapes, colours, counting, letters | Counting, ABC, find it!, big and small, colours |

Pictures are drawn in code or use the device's own emoji, and all sounds are synthesized, so there are no downloads. Sessions end on a timer (the WHO advises no sedentary screen time before age 2), after which a dim rest screen shows. **Sleep** mode keeps the screen dark and only monitors.

## Development

Requires Node.js 22.13 or later.

```bash
npm install
npm run dev        # http://localhost:8080, plus https://<your-LAN-IP>:8443 for phones
npm test           # server, API, security, crypto and scene tests
npm run typecheck
```

`npm run dev` also serves a self-signed HTTPS port so phones on your Wi-Fi can use their cameras; accept the browser warning once per device.

## Production hosting

The repository includes a complete stack: the app, [Caddy](https://caddyserver.com) for automatic HTTPS, and [coturn](https://github.com/coturn/coturn) to relay encrypted media when devices are on different networks (for example, the parent at the office on mobile data).

**On AWS Lightsail, with Terraform** (what this repository deploys to): `node scripts/infra.mjs up` creates the server, static IP, firewall, deploy role and GitHub deploy settings, and `node scripts/infra.mjs down` removes them. Every merge to main then deploys automatically. See [infra/README.md](infra/README.md).

**By hand**, on a small Linux VM with Docker (1 vCPU / 1 GB is plenty for many families):

1. Point a DNS record (for example `peekaboo.example.com`) at the server.
2. Open the firewall: TCP 80 and 443, UDP 443, TCP and UDP 3478, and UDP 49160–49200.
3. Configure and start:

   ```bash
   cp .env.example .env     # set DOMAIN, PUBLIC_IP, and TURN_SECRET (openssl rand -hex 32)
   docker compose up -d --build
   ```

The app container runs read-only, as a non-root user, with all Linux capabilities dropped. Data lives in the `app-data` volume (a single SQLite file); back it up if you want families to keep their pairings across a server rebuild.

### Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `8080` | HTTP port the app listens on |
| `DATA_DIR` | `./data` | Where the SQLite database lives |
| `TRUST_PROXY` | off | Set to `1` behind your own reverse proxy (reads `X-Forwarded-*`) |
| `STUN_URLS` | Google's public STUN | Comma-separated STUN URLs |
| `TURN_URLS` | none | Comma-separated TURN URLs |
| `TURN_SECRET` | none | Shared secret with coturn (`use-auth-secret`), at least 32 characters |
| `DEV_HTTPS_PORT` | none | Extra self-signed HTTPS port, for local testing only |

## Project layout

```
src/shared/     crypto (device keys, invite codes, signatures) and message types
src/server/     HTTP API, WebSocket relay, SQLite storage, security headers, rate limits
src/client/     the web app (React and shadcn/ui): setup, parent home, watch screen, baby screen
  components/   shared UI; ui/ holds the shadcn/ui components
  lib/          identity & trust, WebRTC calls, signaling, storage
  i18n/         English and Persian text (fa.ts must have every key en.ts has), dates and digits
  baby/         scene engine, scenes, picture collections and sounds
deploy/         Caddy and coturn configuration, server launch and deploy scripts
infra/          Terraform: the whole AWS and GitHub set-up (see infra/README.md)
test/           Vitest suites
```

## Known limits

- **Background alerts.** Alerts work while the parent's page is open, including in a background tab. Push notifications when the browser is fully closed are not built yet.
- **iPhone and iPad.** Safari pauses the camera when the baby screen app is in the background. Keep the baby screen in front and plugged in.
- **Keeping the app.** Safari may clear a website's storage after 7 days without use. Adding Peekaboo to the home screen prevents this. If it happens, the app asks to set the device up again.
- **Not a safety device.** Peekaboo is a convenience, not a medical or safety monitor.
