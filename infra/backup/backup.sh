#!/bin/sh
# Kullanım: ./infra/backup/backup.sh [hedef_klasör]   (cron ile günlük çalıştırılabilir)
set -eu
DIR="${1:-./backups}"
mkdir -p "$DIR"
STAMP=$(date +%Y%m%d-%H%M%S)
docker compose exec -T postgres sh -c 'pg_dump -U "$POSTGRES_USER" -Fc "$POSTGRES_DB"' > "$DIR/mk-$STAMP.dump"
find "$DIR" -name 'mk-*.dump' -mtime +14 -delete
echo "Yedek: $DIR/mk-$STAMP.dump"
