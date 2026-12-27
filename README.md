# Peekaboo

Built by [Arax Zaeimi](https://arax.zaeimi.dev), Backend & AI Engineer.

One calm place for everything about your baby, made for busy parents who are not technical: a private baby monitor, the baby log, growth charts, milestones and vaccines, with optional smart insights.

- **Today**: one tap to log a feed (breast with a timer, bottle, solids), sleep (timer), diaper, pumping, temperature, medicine or a note. Shows time since the last feed and diaper, the next nap window for the baby's age, today's totals (feeds, pumped milk, sleep and diapers, plus medicine, temperature, measurements and notes once logged), a 7-day chart and a timeline. **Customize** chooses which of these show and in what order, separately on each phone. Every parent's phone sees the same log.
- **Reports**: totals for any day, week or month, with daily averages, a chart across the days, the details behind each number and a day-by-day list. In Persian, weeks and months follow the Persian calendar.
- **Monitor**: any spare tablet or phone becomes a **baby screen** facing the baby. It shows pictures and sounds picked for the baby's age and sends its camera and microphone to the parents. Watch and listen live, get alerts when the baby cries, talk to the baby, take a photo, and tap **Show me** to appear full screen on the baby screen.
- **Car mode**: put one phone on the car seat and watch from the other, with no internet. The two phones connect to each other directly over a phone's hotspot. Switch between the front and back camera, and use **Night view** and the **Night light** in the dark.
- **Share a live view** with grandparents or a sitter for 15 minutes to 24 hours. They open a link: no account, view only unless you choose more (change the screen, talk, **Show me**, photos), and you can end it at any time.
- **Growth**: weight, length and head on the WHO charts with percentiles, and the CDC's milestone checklist for the baby's age.
- **Health**: the routine vaccine schedule for the family's Canadian province or territory (Public Health Agency of Canada), with due and overdue visits, **Add reminders to my calendar** (a calendar file with an alert a week before each visit), and the last dose of each medicine and the last temperature.
- **Smart insights** (optional): what is typical at this age, what comes next, and patterns in the log, plus **Ask anything**. Works with Anthropic Claude or OpenAI, sends only an anonymous summary, and is off until a parent turns it on.
- **Settings** is the family's admin panel: account, password, two-step sign-in, Google, every signed-in device and shared view (sign out one or all), how long sign-ins last, babies, baby screens, data export and delete.

The app speaks English and Persian (فارسی). A new device asks which one on first open, and it can be changed any time in Settings (parents) or the grown-up panel (baby screen). The words spoken by the baby scenes stay in English.

Video, sound and controls go directly between the family's own devices, encrypted end to end; the server only introduces devices to each other. The baby log is encrypted on the server and never shared. See [SECURITY.md](SECURITY.md).

## How families use it

1. **Create an account** on your phone: email and password, or **Continue with Google**. Save the recovery code it shows (it is the only way back in if you forget your password). Tell it about your baby: name, birth date, and optionally sex (for growth charts) and province (for vaccines). You land on **Today**.
2. **Add a baby screen** (optional). On the tablet that will face the baby, open the site and tap **Set up a baby screen**: no account needed. Then connect your phone to it:
3. **Connect a phone.** Press and hold the round QR button in the top corner of the baby screen for about two seconds (a baby's quick taps do nothing). The grown-up panel opens with a QR code. Point the phone's camera at it and tap the link: the phone joins and goes live. No **Allow** step is needed, because the code was on the baby screen itself. The code changes every few minutes; the panel closes by itself after 3 minutes and the pictures continue.
4. **Watch.** The phone opens the live view: video and sound, crying alerts, **Hold to talk**, **Show me** (the parent appears full screen on the baby screen), **Photo**, and the baby screen's controls (play, rest, sleep, age, screen time). A small box in the corner of the video shows what the baby screen is showing right now; drag it to any corner, or close it with ×.

**More parents.** Tap **Invite the other parent** in **Monitor** or **Settings** and send the link (it works for 24 hours, once), or let them scan the baby screen's code. An existing parent taps **Allow**. Every parent can watch at the same time; each sees who else is watching.

**A new phone.** Sign in to your account. The log is there straight away. To watch, scan a baby screen's code once, or tap **Allow** on the alert your other phone shows.

**Sign-ins end by themselves** after the time chosen in **Settings → Family & security** (30 days without use by default).

**Coming back.** Closing the tab ends the call. Peekaboo opens on **Today**; **Monitor** lists the baby screens. If the connection drops (lock screen, Wi-Fi change), it reconnects by itself.

**Photos.** Tap **Photo** while watching. The baby screen takes a full-resolution still from its camera and sends it over the encrypted call; tap **Download** or **Share**. Photos are kept only on the parent's phone and never pass through the server.

**A second baby screen.** Start it like the first one, then in **Monitor** tap **Add a baby screen** and scan its code. It moves into the family.

**Switch camera and Night view.** While watching, **Switch camera** changes the baby screen between its front and back camera (the back camera is usually sharper in a dark room). **Night view** brightens the picture on your phone and asks the baby screen's camera to take in as much light as it can. It can't see in complete darkness, because phone cameras have no infrared light; a dim light is enough.

**Night light.** Tap **Night light** and the baby screen glows a soft, warm white, enough to light the room. It always turns on very dim, so it can't come on bright by accident, and you turn it up with a slider. It switches the baby screen to its front camera, which faces the same way as the screen. The brightest it gets is that phone's own screen brightness, which a web page can't change. Peekaboo never turns on a phone's flashlight: it can't be dimmed, and it would shine straight into your baby's eyes.

**Songs.** Parents can add MP3 files under **Sounds** while watching. Every parent in the family sees the same list, can search it, and taps a song to play it on the baby screen (with **Repeat** on or off). Songs are kept per family: a file is at most 15 MB, a family can hold 100 songs or 300 MB, and only that family's own parent and baby-screen devices can hear them. They go to a private S3 bucket made by `infra/songs` (or to the data volume when no bucket is set). Guests cannot play songs, and the phone app does not have them yet.

**Admin page.** The person who runs the server opens `/admin` (a link shows in Settings for them). Set `ADMIN_EMAILS` (the `production` environment variable of the same name, comma-separated); each listed account must also have two-step sign-in or Google, so no one can take the page by signing up with that address first. It has five tabs: Overview, Accounts (search, turn an account off or on, sign it out everywhere), Sessions (every device, end a parent's or a guest's sign-in), Logs (sign-ups, sign-ins and admin actions for 90 days, with no IP addresses) and AI and budget (calls and an estimated cost from token counts and the prices you enter, and a monthly budget that pauses smart insights). It never shows baby or pet records, songs or device names, and it is English only.

**Car mode.** For the car, or anywhere without internet. No account is needed.

*With internet, nothing to scan.* If the car seat phone is one of your family's baby screens and a phone in the car has internet (a hotspot from a phone with mobile data is enough), use the family way. On the baby screen, open **Car mode** and tap **Start car seat standby**: its screen stays dark, and its camera starts by itself when someone in the family watches. On your phone, **Car mode** lists your baby screens; tap **Watch**. It is the same end-to-end encrypted call as the Monitor. A web page can't turn a phone's camera on while Peekaboo is closed or the phone is locked, so leave Peekaboo open on the car seat phone (plugged in, if you can).

*Without internet, phone to phone:*

1. Turn on the hotspot on one phone and join it from the other (mobile data can stay off). The car's own Wi-Fi works too.
2. On both phones open Peekaboo and tap **Car mode** (on the first screen, in **Monitor**, on the offline screen, or by long-pressing the home screen icon).
3. On the phone for the car seat, tap **This phone goes on the car seat**, then **Start**. It shows a code.
4. On your phone, tap **This phone is with me** and scan that code. Your phone shows a code back; tap **Next** on the car seat phone and scan it.

The phones connect, the car seat phone's screen goes dark, and you see and hear the baby. You can talk, switch camera, and turn on Night view and the Night light. If the phones lose each other, tap **Connect again** on the car seat phone and scan once more. The phones remember each other: next time, the car seat phone's code is the only one to scan, and the phones connect by themselves (if they don't, tap **Use two codes instead** on the car seat phone). **Forget remembered phones** on car mode's first screen clears this. Peekaboo keeps a copy of itself on the phone (a service worker), so it opens without internet once it has been opened online.

*In the phone app*, car mode works the same way (and a phone can pair with a browser), with a few differences: there are always two codes (remembered phones need a browser feature the app doesn't have), and closing the app does not stop it. A notification shows while the car seat phone is on, and it keeps streaming until you stop it. From your phone you can turn the car seat phone's camera off and on again; on the car seat phone itself, press and hold the round button in the corner and tap **Stop car mode**. Car mode is on the first screen, in **Menu** and on the "Can't reach Peekaboo" screen. Night view and the battery level are web-only for now.

QR codes are read on the device itself (with [jsQR](https://github.com/cozmo/jsQR)); camera frames never leave it.

## Pets

A family can have babies and pets side by side. Add a pet from **Add a baby or pet** (or **Settings → Babies and pets**) and switch with the chips at the top of the screen. Each pet has its own Today, Weight, Health and Reports. Choose Dog, Cat or Other (a rabbit, a bird, a fish and so on). Every kind gets the same log, weight, medicine, vet visits and care card; the shot guide is written for dogs and cats.

- **Today.** One-tap buttons for meals, walks, bathroom, water and more. A walk is a timer (one running walk per pet). Below it: today's counts, a 7-day chart, and the medicine and care due now.
- **Medicine and care.** Repeating care for medicine, flea, tick and worm treatments, and grooming: every N days, weeks or months, at set times of day if wanted. Tap **Done** and the next one is worked out. Overdue items show in red.
- **Health.** Shots with a "next due" date, a general vaccine guide by species (a guide only, your vet knows the local rules), vet visits with cost and follow-up, and allergies and conditions.
- **Early warnings.** Peekaboo looks for patterns in what you logged: repeated vomiting or diarrhea, blood in the stool, a high or very low temperature, drinking much more than usual, not eating, low energy or hiding, weight changing quickly, and signs that need a vet now. It says "tell your vet" or "call your vet now" and gives call buttons for your vet and an emergency vet. It never names an illness. These are patterns in your own log, not a diagnosis.
- **Weight.** A chart, the 30 and 90 day trend, and a body-condition score from 1 to 9.
- **Care card.** One page for a sitter, a kennel or an emergency vet: the pet, food and routine, medicine, health, shots and contacts. Share it as text or print it. The permission-to-treat line is off unless you turn it on for that card.
- **Smart insights** (optional, the same off-by-default switch as for babies). The pet summary sent to the AI model has no name, vet, notes, microchip or dates, only ages and "weeks ago". The model is told it is a veterinary assistant: it never suggests medicines or doses and never says to wait on an urgent sign.
- **Pet cam.** Use the same baby screen: put a phone or tablet where the pet is. Watching, sound alerts, talking, photos and the night light work as for a baby. Scenes, lullabies and screen-time limits are for babies and are hidden for a pet.
- **English and Persian**, on the web and in the phone app.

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
   cp .env.example .env     # set DOMAIN, PUBLIC_IP, TURN_SECRET and DATA_KEY (each: openssl rand -hex 32)
   docker compose up -d --build
   ```

The app container runs read-only, as a non-root user, with all Linux capabilities dropped. Data lives in the `app-data` volume (a single SQLite file). Back it up **together with `.env`**: the baby log is encrypted with `DATA_KEY`, and can't be read without it. The automatic deploy creates `DATA_KEY` once if `.env` doesn't have one, and never replaces it.

**Optional settings from GitHub.** On the automatic deploy you can keep the optional settings in the repository's `production` environment instead of editing `.env` on the server (Settings → Environments → production):

- secrets: `ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `GOOGLE_CLIENT_SECRET`, `FCM_SERVICE_ACCOUNT`
- variables: `GOOGLE_CLIENT_ID`, `AI_PROVIDER`, `ANTHROPIC_MODEL`, `OPENAI_MODEL`, `AI_PER_DAY`

Each deploy copies the ones that are set into the server's `.env`; anything not set keeps the server's value. Run the workflow by hand (Actions → CI and deploy → Run workflow) to apply a change without a new merge.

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
| `DATA_KEY` | required in production | 64 hex characters; encrypts baby records and two-step secrets at rest. In development a key is created in `DATA_DIR` |
| `PUBLIC_URL` | none | The site's address, like `https://peekaboo.example.com`. Needed for Google sign-in (Docker Compose sets it from `DOMAIN`) |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | none | Turn on **Continue with Google**. Redirect URI: `<PUBLIC_URL>/auth/google/callback` |
| `ANTHROPIC_API_KEY` / `OPENAI_API_KEY` | none | Turn on smart insights with Claude or ChatGPT |
| `AI_PROVIDER` | the one with a key | `anthropic` or `openai`, when both keys are set |
| `ANTHROPIC_MODEL` / `OPENAI_MODEL` | `claude-opus-5-5` / `gpt-5` | Model to use |
| `AI_PER_DAY` | `30` | Smart-insight requests per family per day |
| `FCM_SERVICE_ACCOUNT` | none | Turn on alerts to parents' phones: a Firebase service account's JSON key, as base64 on one line. Give the account only the role **Firebase Cloud Messaging API Admin** |

## Project layout

```
src/shared/     crypto (device keys, invite codes, signatures) and message types
src/server/     HTTP API, WebSocket relay, SQLite storage, security headers, rate limits
src/shared/care*.ts  baby log types, WHO growth tables, milestones and Canadian vaccine schedules
src/shared/pets.ts   pet types, species, shots, repeating care and the early-warning rules
src/client/     the web app (React and shadcn/ui)
  views/        sign-in, Today, Monitor, Growth, Health, Settings, guest view, baby screen
  components/   shared UI and charts; ui/ holds the shadcn/ui components
  lib/          identity & trust, WebRTC calls, signaling, the shared baby-log store, vaccines
  i18n/         English and Persian text (fa.ts and hub-fa.ts must have every key), dates and digits
  baby/         scene engine, scenes, picture collections and sounds
deploy/         Caddy and coturn configuration, server launch and deploy scripts
infra/          Terraform: the whole AWS and GitHub set-up (see infra/README.md)
test/           Vitest suites
```

## Known limits

- **Background alerts.** With **Listen for crying** on (in the baby screen's grown-up panel), the Android app gets an alert when it is loud or the baby screen disappears, even when the app is closed. Alerts can be late or lost, so don't rely on them alone. In a browser, alerts work while the parent's page is open, including in a background tab. Movement alerts need someone watching. Vaccine reminders use the phone's own calendar instead.
- **Pets: reminders.** Medicine, shot and care reminders show inside the app (Today, Health and the badges). They are not sent as phone alerts yet.
- **Pets: early warnings** are patterns in what you logged. They are not a diagnosis and not a replacement for a vet. They only see what you write down, so a gap in the log hides a problem.
- **Pets: sign-in and welcome screens** still talk about "your baby". The app itself says "baby or pet" once you are in.
- **Vaccine schedules** are the routine publicly funded ones for babies and young children. They are a guide: the family's public health unit or doctor has the final word.
- **iPhone and iPad.** Safari pauses the camera when the baby screen app is in the background. Keep the baby screen in front and plugged in.
- **Car mode** needs both phones on the same Wi-Fi or hotspot, and both screens on (the app keeps them awake). It has been tested between two browsers on one computer; some phones may not let the browser use the hotspot they run themselves. If the phones can't find each other, run the hotspot on the other phone, or use the car's Wi-Fi. A dropped connection needs the two codes scanned again.
- **Keeping the app.** Safari may clear a website's storage after 7 days without use. Adding Peekaboo to the home screen prevents this. If it happens, the app asks to set the device up again.
- **Not a safety device.** Peekaboo is a convenience, not a medical or safety monitor.
