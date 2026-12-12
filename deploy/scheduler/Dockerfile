# Scheduler and tools: reminder/report jobs, nightly backups, migrations.
# Based on the official Postgres image for psql/pg_dump 17; busybox provides crond and wget.
FROM postgres:17-alpine
COPY *.sh /usr/local/bin/
RUN chmod +x /usr/local/bin/*.sh
ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
