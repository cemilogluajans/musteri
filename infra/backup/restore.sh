#!/bin/sh
# Kullanım: ./infra/backup/restore.sh backups/mk-YYYYMMDD-HHMMSS.dump
set -eu
FILE="$1"
docker compose exec -T postgres sh -c 'pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --clean --if-exists' < "$FILE"
echo "Geri yüklendi: $FILE"
