# Peekaboo

A private baby monitor and a calm, age-right screen for babies, made for busy parents who are not technical.

- **Baby screen**: any spare tablet or phone, facing the baby. It shows pictures and sounds picked for the baby's age and sends its camera and microphone to the parents.
- **Parent devices**: phone or computer. Watch and listen live, get alerts when the baby cries, control the baby screen, talk to the baby, and tap **Show me** to appear full screen on the baby screen (a two-way video call).

Video, sound and controls go directly between the family's own devices, encrypted end to end. The server only introduces devices to each other. See [SECURITY.md](SECURITY.md).

## How families use it

1. **Parent**: open the site and tap **I'm a parent**, then **No, I'm the first**. That's the whole sign-up: no email, no password.
2. **Add a baby screen**: the parent's phone shows a QR code. On the tablet, open the site and tap **This is for my baby**. Its camera opens inside Peekaboo; hold the phone up to it. (The code is also shown in letters, to type if there's no camera.) Tap **Join**.
3. Back on the parent's phone, tap **Allow**.
4. On the tablet, tap **Start**. Parents can now tap **Watch**.

**More parents**: on a parent's phone, tap **Add a parent** under **Parents** on the home screen. On the other phone, open the site and tap **I'm a parent**, then **Yes, join them**, and point it at the code. Every parent can watch and control the baby screen at the same time; each sees who else is watching. If two parents use **Show me**, the baby sees whoever tapped it last, and the other parent is told.

QR codes are read on the device itself (with [jsQR](https://github.com/cozmo/jsQR)); camera frames never leave it.

## What the baby sees

| Age | Approach | Scenes |
|---|---|---|
| 0–3 months | High-contrast black and white, slow movement | Bullseye, checkerboard, face, stripes |
| 3–6 months | Black, white and red; slow objects to follow | Red ball, big shapes |
| 6–12 months | Bold colour; tap and something happens | Peekaboo animals, tap sparkles, aquarium |
| 12–24 months | Names and sounds | Animal names, pop the bubbles |
| 2–3 years | Shapes, colours, counting | Shapes and colours, count to five |

All pictures are drawn in code and all sounds are synthesized. Sessions end on a timer (the WHO advises no sedentary screen time before age 2), after which a dim rest screen shows. **Sleep** mode keeps the screen dark and only monitors.

## Development

Requires Node.js 22.13 or later.

```bash
npm install
npm run dev        # http://localhost:8080, plus https://<your-LAN-IP>:8443 for phones
npm test           # server, API, security and crypto tests
npm run typecheck
```

`npm run dev` also serves a self-signed HTTPS port so phones on your Wi-Fi can use their cameras; accept the browser warning once per device.

## Production hosting

The repository includes a complete stack: the app, [Caddy](https://caddyserver.com) for automatic HTTPS, and [coturn](https://github.com/coturn/coturn) to relay encrypted media when devices are on different networks (for example, the parent at the office on mobile data).

On a small Linux VM with Docker (1 vCPU / 1 GB is plenty for many families):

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
src/client/     the web app: onboarding, parent home, watch screen, baby screen
  lib/          identity & trust, WebRTC calls, signaling, storage
  baby/         scenes and sounds
deploy/         Caddy and coturn configuration
test/           Vitest suites
```

## Known limits

- **Background alerts.** Alerts work while the parent's page is open, including in a background tab. Push notifications when the browser is fully closed are not built yet.
- **iPhone and iPad.** Safari pauses the camera when the baby screen app is in the background. Keep the baby screen in front and plugged in.
- **Keeping the app.** Safari may clear a website's storage after 7 days without use. Adding Peekaboo to the home screen prevents this. If it happens, the app asks to set the device up again.
- **Not a safety device.** Peekaboo is a convenience, not a medical or safety monitor.
