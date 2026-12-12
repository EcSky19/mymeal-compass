#!/usr/bin/env bash
# MyMeal Compass deploy helper. Run on the server from the repository checkout.
#
#   ./deploy/deploy.sh init [domain]      create deploy/.env with generated secrets, check the server
#   ./deploy/deploy.sh nginx              install the Nginx site for the domain, then run certbot
#   ./deploy/deploy.sh check              show the deployed commit and test that sign-in redirects use your domain
#   ./deploy/deploy.sh migrate [file]     apply pending database migrations (or one file)
#   ./deploy/deploy.sh migrate --mark <file>   record a file you already ran in the Supabase SQL editor
#   ./deploy/deploy.sh                    pull the latest code, rebuild, restart, wait until healthy
#   ./deploy/deploy.sh --no-pull          same without git pull
#   ./deploy/deploy.sh backup             run the database backup now
#   ./deploy/deploy.sh run-job notifications|reports
#   ./deploy/deploy.sh status | logs [app|scheduler] | restart | stop
set -euo pipefail
SELF=$(realpath "$0")
cd "$(dirname "$SELF")"
ENV_FILE=.env

say()  { printf '\033[1m%s\033[0m\n' "$*"; }
warn() { printf '\033[33mWarning:\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[31mError:\033[0m %s\n' "$*" >&2; exit 1; }
get()  { grep -E "^$1=" "$ENV_FILE" 2>/dev/null | tail -1 | cut -d= -f2- || true; }
setv() { # setv KEY VALUE: replace or append in .env
  if grep -qE "^$1=" "$ENV_FILE"; then
    local esc; esc=$(printf '%s' "$2" | sed -e 's/[\/&|]/\\&/g')
    sed -i "s|^$1=.*|$1=$esc|" "$ENV_FILE"
  else
    printf '%s=%s\n' "$1" "$2" >> "$ENV_FILE"
  fi
}
dc() { docker compose "$@"; }

need_docker() {
  docker compose version >/dev/null 2>&1 || die "Docker with the compose plugin is required (https://docs.docker.com/engine/install/ubuntu/)."
}
need_env() {
  [[ -f $ENV_FILE ]] || die "deploy/.env is missing. Run: ./deploy/deploy.sh init"
  chmod 600 "$ENV_FILE"
  local missing=()
  for v in APP_DOMAIN DATABASE_URL NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_ANON_KEY SUPABASE_SERVICE_ROLE_KEY CRON_SECRET; do
    local val; val=$(get "$v")
    [[ -z $val || $val == *"<"* ]] && missing+=("$v")
  done
  ((${#missing[@]} == 0)) || die "Fill in deploy/.env first: ${missing[*]}"
  grep -qE "^OPENAI_" "$ENV_FILE" && warn "OPENAI_API_KEY/OPENAI_MODEL in deploy/.env are no longer used; the app uses ANTHROPIC_API_KEY now."
  [[ -z $(get ANTHROPIC_API_KEY) ]] && warn "ANTHROPIC_API_KEY is empty, so AI features are off (the app still works without them)."
  [[ -z $(get GOOGLE_MAPS_API_KEY) ]] && say "No GOOGLE_MAPS_API_KEY: Find Food Near Me will show that it isn't set up."
  true
  if [[ -n $(get AUTH_MODE) || -n $(get PLACES_DEMO) ]]; then die "Remove AUTH_MODE and PLACES_DEMO from deploy/.env on a public server."; fi
}

check_server() {
  local mem_mb avail_mb disk_gb
  mem_mb=$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)
  avail_mb=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
  disk_gb=$(df -Pk . | awk 'NR==2 {print int($4/1024/1024)}')
  say "Server: ${mem_mb} MB RAM (${avail_mb} MB available), ${disk_gb} GB disk free"
  ((avail_mb < 900)) && warn "Less than ~900 MB of RAM is free. The app needs ~300-600 MB, and building it needs ~1.5 GB. Consider a swap file: see README → Self-hosting."
  if ! swapon --show 2>/dev/null | grep -q .; then
    warn "No swap is configured. Building the image can briefly use 1.5 GB; a 2 GB swap file is a cheap safety net (README → Self-hosting)."
  fi
  ((disk_gb < 4)) && warn "Less than 4 GB of disk is free. The image and build cache need about 2 GB."
  local port; port=$(get APP_PORT); port=${port:-3710}
  if ss -ltn 2>/dev/null | awk '{print $4}' | grep -qE "[:.]$port\$" && ! docker ps --format '{{.Ports}}' | grep -q "127.0.0.1:$port->"; then
    warn "Port $port is already in use on this server. Pick another APP_PORT in deploy/.env."
  fi
  return 0
}

wait_healthy() {
  printf 'Waiting for the app to become healthy'
  local id status
  for _ in $(seq 1 60); do
    id=$(dc ps -q app)
    status=$(docker inspect -f '{{.State.Health.Status}}' "$id" 2>/dev/null || echo starting)
    if [[ $status == healthy ]]; then echo ' ok'; return 0; fi
    [[ $status == unhealthy ]] && break
    printf '.'; sleep 3
  done
  echo
  dc logs --tail=60 app >&2
  die "The app didn't become healthy. Check DATABASE_URL and the Supabase keys in deploy/.env."
}

# Sign-in links must come back to the public domain, never the container's own 0.0.0.0:3000.
check_redirects() {
  local port domain loc; port=$(get APP_PORT); port=${port:-3710}; domain=$(get APP_DOMAIN)
  loc=$(curl -s -o /dev/null -w '%{redirect_url}' -H "Host: $domain" -H "X-Forwarded-Host: $domain" -H 'X-Forwarded-Proto: https' "http://127.0.0.1:$port/auth/callback?code=check" || true)
  if [[ $loc == "https://$domain/"* ]]; then say "Sign-in redirects OK: $loc"
  else warn "Sign-in redirect goes to '$loc' instead of https://$domain/. Check that the latest code is deployed (./deploy/deploy.sh)."; fi
}

cmd=${1:-up}
case $cmd in
  init)
    need_docker
    domain=${2:-mymealcompass.mingly.ai}
    if [[ -f $ENV_FILE ]]; then
      say "deploy/.env already exists; only filling in missing generated values."
    else
      cp .env.example "$ENV_FILE"
      setv APP_DOMAIN "$domain"
      setv VAPID_SUBJECT "https://$domain"
    fi
    chmod 600 "$ENV_FILE"
    [[ -z $(get CRON_SECRET) ]] && setv CRON_SECRET "$(openssl rand -hex 32)"
    if [[ -z $(get VAPID_PRIVATE_KEY) ]]; then
      keys=$(docker run --rm node:22-alpine node -e '
        const { generateKeyPairSync } = require("crypto");
        const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "prime256v1" });
        const pub = publicKey.export({ format: "jwk" }), prv = privateKey.export({ format: "jwk" });
        const b = (s) => Buffer.from(s, "base64url");
        console.log(Buffer.concat([Buffer.from([4]), b(pub.x), b(pub.y)]).toString("base64url") + " " + prv.d);')
      setv NEXT_PUBLIC_VAPID_PUBLIC_KEY "${keys% *}"
      setv VAPID_PRIVATE_KEY "${keys#* }"
    fi
    mkdir -p backups
    check_server
    say "Created deploy/.env for $(get APP_DOMAIN) with CRON_SECRET and push keys."
    echo "Next: open deploy/.env and paste your Supabase URL, anon key, service role key and the"
    echo "two database URLs (README → Self-hosting, step 3). Then run ./deploy/deploy.sh migrate"
    ;;
  nginx)
    need_env
    domain=$(get APP_DOMAIN); port=$(get APP_PORT); port=${port:-3710}
    command -v nginx >/dev/null || die "Nginx isn't installed."
    site=/etc/nginx/sites-available/$domain
    if [[ -e $site ]]; then
      warn "$site already exists; leaving it as it is."
    else
      sed -e "s/mymealcompass\.mingly\.ai/$domain/g" -e "s/127\.0\.0\.1:3710/127.0.0.1:$port/" nginx.conf.example | sudo tee "$site" >/dev/null
      sudo ln -sf "$site" "/etc/nginx/sites-enabled/$domain"
    fi
    sudo nginx -t
    sudo systemctl reload nginx
    say "Nginx serves http://$domain. Getting the HTTPS certificate..."
    if command -v certbot >/dev/null; then
      sudo certbot --nginx -d "$domain" --redirect
    else
      warn "certbot isn't installed. Run: sudo apt install -y certbot python3-certbot-nginx && sudo certbot --nginx -d $domain --redirect"
    fi
    ;;
  migrate)
    need_docker; need_env
    dc build scheduler >/dev/null
    dc run --rm --no-deps -T scheduler migrate.sh "${@:2}"
    ;;
  up|--no-pull)
    need_docker; need_env; check_server
    if [[ $cmd == up && -d ../.git ]]; then say "Pulling the latest code..."; git -C .. pull --ff-only; fi
    say "Building (this takes a few minutes the first time)..."
    dc build --pull
    say "Starting..."
    dc up -d --remove-orphans
    wait_healthy
    docker image prune -f >/dev/null
    check_redirects
    say "Deployed $(git -C .. log -1 --format='%h %s' 2>/dev/null): https://$(get APP_DOMAIN)"
    ;;
  check)    need_env; say "Code: $(git -C .. log -1 --format='%h %s' 2>/dev/null)"; check_redirects ;;
  backup)   need_env; dc exec scheduler sh -c '. /etc/mmc.env; backup.sh' ;;
  run-job)  need_env; dc exec scheduler sh -c ". /etc/mmc.env; job.sh ${2:?notifications or reports}" ;;
  status)   dc ps ;;
  logs)     dc logs -f --tail=100 ${2:-} ;;
  restart)  dc restart; wait_healthy ;;
  stop)     dc down ;;
  *)        sed -n '2,13p' "$SELF"; exit 1 ;;
esac
