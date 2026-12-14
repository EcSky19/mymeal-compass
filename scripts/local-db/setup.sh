#!/usr/bin/env bash
# Creates a local database with the Supabase stub + migrations (for dev auth and integration tests).
# Usage: DATABASE_URL=postgres://postgres@localhost:5432/mmc npm run db:local
set -euo pipefail
URL="${DATABASE_URL:?Set DATABASE_URL}"
DB="${URL##*/}"; ADMIN="${URL%/*}/postgres"
psql "$ADMIN" -tc "select 1 from pg_database where datname='$DB'" | grep -q 1 || psql "$ADMIN" -c "create database \"$DB\""
psql "$URL" -v ON_ERROR_STOP=1 -q -f scripts/local-db/supabase-stub.sql -f supabase/migrations/0001_init.sql
# 0002_storage.sql needs Supabase Storage and is skipped locally.
for f in supabase/migrations/0003_*.sql supabase/migrations/0004_*.sql supabase/migrations/0006_*.sql supabase/migrations/0007_*.sql supabase/migrations/0008_*.sql; do psql "$URL" -v ON_ERROR_STOP=1 -q -f "$f"; done
echo "Local database ready: $URL"
