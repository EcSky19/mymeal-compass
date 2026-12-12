#!/bin/sh
# Database backup to /backups (deploy/backups on the server), keeping BACKUP_KEEP_DAYS days.
# Dumps your app's data: the public schema plus Supabase Auth users. Uploaded files stay in
# Supabase Storage and aren't included.
set -eu
url="${BACKUP_DATABASE_URL:?Set BACKUP_DATABASE_URL (Supabase session pooler or direct connection URL)}"
stamp=$(date -u +%Y%m%d-%H%M%S)
dir=/backups
mkdir -p "$dir"
umask 077
pg_dump "$url" -Fc --no-owner --no-privileges -n public -n auth -f "$dir/db-$stamp.dump.partial"
mv "$dir/db-$stamp.dump.partial" "$dir/db-$stamp.dump"
find "$dir" -name 'db-*.dump' -mtime +"${BACKUP_KEEP_DAYS:-14}" -delete
echo "$(date -u +%FT%TZ) backup ok: db-$stamp.dump ($(du -h "$dir/db-$stamp.dump" | cut -f1))"
