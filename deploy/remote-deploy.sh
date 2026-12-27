#!/usr/bin/env bash
# Runs on the server (called by GitHub Actions over SSH). Installs the uploaded
# image and config, restarts the stack, and waits until the app is healthy.
set -euo pipefail

TAG="${1:?usage: remote-deploy.sh <git-sha>}"
[[ "$TAG" =~ ^[0-9a-f]{40}$ ]] || { echo "bad tag" >&2; exit 1; }

APP=/opt/peekaboo
IN="$APP/incoming"
cd "$APP"
[[ -f .env ]] || { echo "missing $APP/.env (run the one-time setup first)" >&2; exit 1; }

# Optional settings sent from GitHub (see the workflow). Each one replaces the line with the same
# name; anything not sent keeps its current value. The file is removed straight away.
SETTINGS="$IN/app-settings.env"
if [[ -s "$SETTINGS" ]]; then
  while IFS= read -r line; do
    key="${line%%=*}"
    case "$key" in
      ANTHROPIC_API_KEY|OPENAI_API_KEY|GOOGLE_CLIENT_SECRET|GOOGLE_CLIENT_ID|AI_PROVIDER|ANTHROPIC_MODEL|OPENAI_MODEL|AI_PER_DAY) ;;
      SONGS_BUCKET|SONGS_REGION|SONGS_ACCESS_KEY_ID|SONGS_SECRET_ACCESS_KEY|FCM_SERVICE_ACCOUNT) ;;
      ADMIN_EMAILS)
        # Email addresses, comma-separated: the people who may open the admin page.
        [[ "${line#*=}" =~ ^[A-Za-z0-9._+@,-]+$ ]] || { echo "bad $key" >&2; exit 1; }
        ;;
      DOMAIN|EXTRA_DOMAINS)
        # Host names only (EXTRA_DOMAINS: comma-separated). Caddy wants ", " between site addresses.
        value="${line#*=}"
        host='[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+'
        if [[ "$key" == DOMAIN ]]; then re="^$host\$"; else re="^$host(,$host)*\$"; fi
        [[ "$value" =~ $re ]] || { echo "bad $key" >&2; exit 1; }
        line="$key=${value//,/, }"
        ;;
      *) echo "ignoring unknown setting" >&2; continue ;;
    esac
    ( umask 077; grep -v "^$key=" .env > .env.new || true; printf '%s\n' "$line" >> .env.new; cat .env.new > .env; rm -f .env.new )
    echo "Set $key"
  done < "$SETTINGS"
fi
rm -f "$SETTINGS"

# The key that encrypts baby records at rest. Made once and never replaced: losing it
# makes the stored records unreadable, so back up .env along with the data volume.
if ! grep -qE '^DATA_KEY=[0-9a-f]{64}$' .env; then
  sed -i '/^DATA_KEY=/d' .env
  ( umask 077; echo "DATA_KEY=$(head -c 32 /dev/urandom | od -An -tx1 | tr -d ' \n')" >> .env )
  echo "Created DATA_KEY in $APP/.env"
fi

mkdir -p deploy
install -m 644 "$IN/docker-compose.yml" docker-compose.yml
install -m 644 "$IN/Caddyfile" deploy/Caddyfile
install -m 644 "$IN/turnserver.conf" deploy/turnserver.conf

echo "Loading image peekaboo:$TAG"
gunzip -c "$IN/image.tar.gz" | docker load

if grep -q '^APP_TAG=' .env; then sed -i "s/^APP_TAG=.*/APP_TAG=$TAG/" .env; else echo "APP_TAG=$TAG" >> .env; fi

docker compose up -d --no-build --remove-orphans

for i in $(seq 1 30); do
  if docker compose exec -T app wget -qO- http://127.0.0.1:8080/healthz >/dev/null 2>&1; then
    echo "Peekaboo $TAG is healthy."
    break
  fi
  if [[ $i == 30 ]]; then
    docker compose logs --tail 80 app
    echo "App did not become healthy." >&2
    exit 1
  fi
  sleep 2
done

rm -f "$IN"/*
# Keep recent images for quick rollback; drop older unused ones.
docker image prune -af --filter "until=168h" >/dev/null || true
