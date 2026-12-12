#!/bin/sh
# Usage:
#   migrate.sh            apply every supabase/migrations/*.sql not yet recorded, in order
#   migrate.sh <file>     apply one file (e.g. 0004_phase4.sql) and record it
#   migrate.sh --mark <file>   record a file as applied without running it (you ran it in the SQL editor)
# Each file runs in one transaction. Applied files are recorded in public._mmc_migrations.
set -eu
url="${MIGRATION_DATABASE_URL:-${DATABASE_URL:?DATABASE_URL is not set}}"
q() { psql "$url" -v ON_ERROR_STOP=1 -q "$@"; }
q <<'SQL'
create table if not exists public._mmc_migrations (name text primary key, applied_at timestamptz not null default now());
alter table public._mmc_migrations enable row level security;
revoke all on public._mmc_migrations from anon, authenticated;
SQL
apply() {
  name=$(basename "$1")
  echo "Applying $name"
  { cat "$1"; echo; echo "insert into public._mmc_migrations (name) values ('$name');"; } | q -1
}
case "${1:-}" in
  --mark)
    name=$(basename "${2:?file name}")
    q -c "insert into public._mmc_migrations (name) values ('$name') on conflict do nothing"
    echo "Recorded $name as applied." ;;
  "")
    n=0
    for f in /migrations/*.sql; do
      name=$(basename "$f")
      [ -n "$(psql "$url" -tA -c "select 1 from public._mmc_migrations where name = '$name'")" ] && continue
      apply "$f"; n=$((n + 1))
    done
    echo "Migrations up to date ($n applied now)." ;;
  *)
    f="/migrations/$(basename "$1")"
    [ -f "$f" ] || { echo "No such migration: $1" >&2; exit 1; }
    apply "$f" ;;
esac
