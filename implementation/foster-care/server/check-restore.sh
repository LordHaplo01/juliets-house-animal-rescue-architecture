#!/usr/bin/env bash
# Restores the newest backup into a separate temporary database and folder, compares
# everything with what was recorded when the backup was made, and removes the copy.
# It never connects to the real database or changes the real photos.
set -euo pipefail
umask 077

tools=$(cd "$(dirname "$0")" && pwd)
backups=${BACKUP_DIRECTORY:-/backups}
# The real database's address and password are not used here.
unset PGHOST PGPORT PGUSER PGDATABASE PGPASSWORD PASSWORD_FILE

last=$(find "$backups" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??_??-??-??' | sort | tail -n 1)
[[ -n $last ]] || { echo 'There is no backup yet.' >&2; exit 1; }
echo "Restoring ${last##*/} into a temporary copy..."

work=$(mktemp -d "${RESTORE_DIRECTORY:-/restore-check}/check-XXXXXX")
finish() {
    [[ -e $work/data/postmaster.pid ]] && pg_ctl stop --silent --mode=immediate --pgdata="$work/data" || true
    rm -rf "$work"
}
trap finish EXIT
trap 'exit 1' TERM INT

password=$(od -An -N24 -tx1 /dev/urandom | tr -d ' \n')
printf '%s\n' "$password" > "$work/password"
(
    # PostgreSQL needs a name for the account this runs as. The official image does the same.
    if ! getent passwd "$(id -u)" > /dev/null; then
        for wrapper in /usr/lib/*/libnss_wrapper.so; do
            printf 'postgres:x:%s:%s::/:/bin/false\n' "$(id -u)" "$(id -g)" > "$work/passwd"
            printf 'postgres:x:%s:\n' "$(id -g)" > "$work/group"
            export LD_PRELOAD=$wrapper NSS_WRAPPER_PASSWD=$work/passwd NSS_WRAPPER_GROUP=$work/group
        done
    fi
    initdb --pgdata="$work/data" --username=postgres --pwfile="$work/password" --auth=scram-sha-256 \
        --encoding=UTF8 --locale-provider=builtin --builtin-locale=C.UTF-8 --locale=C > "$work/log" 2>&1
) || { cat "$work/log" >&2; exit 1; }

export PGHOST=127.0.0.1 PGPORT=${RESTORE_PORT:-55499} PGUSER=postgres PGPASSWORD=$password
pg_ctl start --silent --wait --pgdata="$work/data" --log="$work/log" \
    --options="-c listen_addresses=127.0.0.1 -c port=$PGPORT -c unix_socket_directories=''" ||
    { cat "$work/log" >&2; exit 1; }
psql -X -q -v ON_ERROR_STOP=1 -c 'CREATE ROLE foster_care_app' -c 'CREATE ROLE platform_migration' -c 'CREATE ROLE platform_backup' \
    -c 'CREATE DATABASE restored OWNER platform_migration' postgres
pg_restore --exit-on-error --dbname=restored "$last/database.dump"
cp -R "$backups/photos" "$work/photos"

result=0
psql -X -q -A -t -v ON_ERROR_STOP=1 -f "$tools/contents.sql" restored > "$work/tables.txt"
if diff "$last/tables.txt" "$work/tables.txt" > "$work/differences"; then
    echo "Database: all $(wc -l < "$work/tables.txt") tables match."
else
    echo 'Database: DIFFERENT. These tables do not match:' >&2
    sed -n 's/^[<>] \([^|]*\)|.*/  \1/p' "$work/differences" | sort -u >&2
    result=1
fi
psql -X -q -A -t -v ON_ERROR_STOP=1 -f "$tools/photos.sql" restored > "$work/photos.sha256"
count=$(wc -l < "$work/photos.sha256")
if [[ $count == 0 ]] || (cd "$work/photos" && sha256sum --check --quiet "$work/photos.sha256"); then
    echo "Photos: all $count files match."
else
    echo 'Photos: DIFFERENT. Some files are missing or damaged.' >&2
    result=1
fi
echo "Animals: $(psql -X -q -A -t -c 'SELECT count(*) FROM platform.animal' restored)"
if [[ $result == 0 ]]; then echo 'Everything matches. The temporary copy is removed.'; else echo 'THE BACKUP IS NOT GOOD.' >&2; fi
exit "$result"
