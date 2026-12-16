# Peekaboo

Private baby monitor, baby log and baby screen. Node.js and TypeScript, React with shadcn/ui, SQLite, WebRTC. See README.md and SECURITY.md.

## Priorities
1. Privacy and security come first. Keep video and audio end-to-end encrypted between family devices, and keep device pairing intact.
2. Users are busy parents who are not technical. Use plain words and few steps.

## Commands
- `npm run typecheck`, `npm test`, `npm run build`: CI runs all three.
- `npm run dev`: http://localhost:8080, plus HTTPS on :8443 for phones.
- The server allows 10 new families per hour per IP. Restart the test server between repeated browser runs.

## Layout
- `src/server/`: API, WebSocket relay, storage, security headers, rate limits.
- `src/shared/`: crypto, message types, baby log types, growth and vaccine data.
- `src/client/`: `views/`, `components/`, `lib/`, `baby/` (scene engine), `i18n/`.
- `deploy/`, `infra/`: server scripts and Terraform. `test/`: Vitest suites.

## Rules
- The app speaks English and Persian: `i18n/fa.ts` and `i18n/hub-fa.ts` must have every key.
- A merge to main deploys to production. Open a PR and hand it over; never merge or push to main.
- This repo is public: no secrets or personal data in code, tests or commit messages.
