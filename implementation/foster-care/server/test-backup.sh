#!/usr/bin/env bash
# Tests backup.sh and check-restore.sh with made-up data and a temporary PostgreSQL.
# The image build runs it. It needs PostgreSQL 18's programs and an ordinary user.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
trap 'pg_ctl stop --silent --mode=immediate --pgdata="$work/data" || true; rm -rf "$work"' EXIT
mkdir -p "$work"/{backups,restore,photos/originals,photos/display}
echo made-up > "$work/password"
echo 'organization: {}' > "$work/settings.yaml"

export PGHOST=127.0.0.1 PGPORT=55498 PGUSER=postgres PGDATABASE=postgres PGPASSWORD=made-up
initdb --pgdata="$work/data" --username=postgres --pwfile="$work/password" --auth=scram-sha-256 > /dev/null
pg_ctl start --silent --wait --pgdata="$work/data" --log="$work/log" --options="-c listen_addresses=127.0.0.1 -c port=$PGPORT -c unix_socket_directories=''"
run() { psql -X -q -v ON_ERROR_STOP=1 "$@"; }
run -c 'CREATE ROLE foster_care_app' -c "CREATE ROLE platform_migration LOGIN PASSWORD 'made-up'" \
    -c "CREATE ROLE platform_backup LOGIN PASSWORD 'made-up'" -c 'GRANT pg_read_all_data TO platform_backup' \
    -c 'CREATE DATABASE volunteer_platform OWNER platform_migration'
export PGDATABASE=volunteer_platform PGUSER=platform_migration
run -c 'CREATE SCHEMA platform'
for file in "$here"/../migrations/*.sql; do run --single-transaction -f "$file"; done

photo=11111111-1111-4111-8111-111111111111
echo 'not really a photo' > "$work/photos/originals/$photo"
checksum=$(sha256sum "$work/photos/originals/$photo" | cut -d' ' -f1)
run -c "INSERT INTO platform.person (id, name) VALUES ('$photo', 'Test Person')" \
    -c "INSERT INTO platform.animal (name) VALUES ('Test \"Kitten\" | é')" \
    -c "INSERT INTO platform.document (id, original_type, byte_size, checksum, processing_state, uploaded_by)
        VALUES ('$photo', 'image/jpeg', 19, '$checksum', 'unsupported', '$photo')"

export PGUSER=platform_backup PASSWORD_FILE=$work/password BACKUP_DIRECTORY=$work/backups RESTORE_DIRECTORY=$work/restore \
    PHOTO_DIRECTORY=$work/photos SETTINGS_FILE=$work/settings.yaml
fail() { echo "FAILED: $1" >&2; exit 1; }

! bash "$here/backup.sh" healthy || fail 'healthy without a backup'
bash "$here/backup.sh" now
bash "$here/backup.sh" healthy || fail 'not healthy after a backup'
bash "$here/check-restore.sh" || fail 'a good backup was refused'
[[ -z $(ls -A "$work/restore") ]] || fail 'the temporary copy was left behind'

echo damaged > "$work/backups/photos/originals/$photo"
! bash "$here/check-restore.sh" > /dev/null 2>&1 || fail 'a damaged photo was not noticed'
cp "$work/photos/originals/$photo" "$work/backups/photos/originals/$photo"
last=$(find "$work/backups" -maxdepth 1 -name '20*')
sed -i 's/^platform.animal|1|/platform.animal|2|/' "$last/tables.txt"
! bash "$here/check-restore.sh" > /dev/null 2>&1 || fail 'a missing row was not noticed'
echo 'The backup and restore check work.'
