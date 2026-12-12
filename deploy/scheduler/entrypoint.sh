#!/bin/sh
# Writes the crontab from the environment and runs busybox crond in the foreground.
# Given a command (migrate.sh, backup.sh, job.sh ...), runs that instead.
set -eu
if [ "$#" -gt 0 ]; then exec "$@"; fi
: "${CRON_SECRET:?CRON_SECRET is not set}"
NOTIFY_SCHEDULE="${NOTIFY_SCHEDULE:-*/15 * * * *}"
REPORTS_SCHEDULE="${REPORTS_SCHEDULE:-0 6 * * 1}"
BACKUP_SCHEDULE="${BACKUP_SCHEDULE:-30 3 * * *}"

# crond jobs don't inherit the container environment, so keep it in a root-only file.
: > /etc/mmc.env
for v in CRON_SECRET APP_URL DATABASE_URL BACKUP_DATABASE_URL BACKUP_KEEP_DAYS; do
  eval "val=\${$v:-}"
  printf "export %s='%s'\n" "$v" "$(printf %s "$val" | sed "s/'/'\\\\''/g")" >> /etc/mmc.env
done
chmod 600 /etc/mmc.env

{
  echo "${NOTIFY_SCHEDULE} . /etc/mmc.env; job.sh notifications > /proc/1/fd/1 2>&1"
  echo "${REPORTS_SCHEDULE} . /etc/mmc.env; job.sh reports > /proc/1/fd/1 2>&1"
  if [ -n "${BACKUP_DATABASE_URL:-}" ]; then
    echo "${BACKUP_SCHEDULE} . /etc/mmc.env; backup.sh > /proc/1/fd/1 2>&1"
  fi
} > /etc/crontabs/root
chmod 600 /etc/crontabs/root
echo "Scheduler started (UTC): notifications '${NOTIFY_SCHEDULE}', reports '${REPORTS_SCHEDULE}', backup '$([ -n "${BACKUP_DATABASE_URL:-}" ] && echo "${BACKUP_SCHEDULE}" || echo off: set BACKUP_DATABASE_URL)'"
exec crond -f -l 8
