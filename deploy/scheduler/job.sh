#!/bin/sh
# Usage: job.sh notifications|reports   Calls the app's cron endpoint with CRON_SECRET.
set -u
url="${APP_URL:-http://app:3000}/api/cron/$1"
if out=$(wget -q -O - -T 300 --header "Authorization: Bearer ${CRON_SECRET}" "$url" 2>&1); then
  echo "$(date -u +%FT%TZ) $1 ok: $out"
else
  echo "$(date -u +%FT%TZ) $1 FAILED: $out"
fi
