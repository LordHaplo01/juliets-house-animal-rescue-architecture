#!/usr/bin/env bash
# Saves a copy of the database, photos, and settings every night, in the official
# PostgreSQL image. The server's own backup tool then copies the backups folder.
#
#   backup.sh           wait, and save a copy every night
#   backup.sh now       save a copy now
#   backup.sh healthy   succeed only if there is a good copy from the last 36 hours
set -euo pipefail
umask 077

tools=$(cd "$(dirname "$0")" && pwd)
backups=${BACKUP_DIRECTORY:-/backups}
photos=${PHOTO_DIRECTORY:-/photos}
settings=${SETTINGS_FILE:-/settings/settings.yaml}
keep=14

# Finished copies, oldest first. Each is a folder named by date and time.
finished() { find "$backups" -mindepth 1 -maxdepth 1 -type d -name '20??-??-??_??-??-??' | sort; }

save() {
    local work=$backups/unfinished name list=$backups/unfinished/photos.sha256
    PGPASSWORD=$(cat "$PASSWORD_FILE")
    export PGPASSWORD WORK=$work
    rm -rf "$work"
    mkdir -p "$work" "$backups/photos/originals" "$backups/photos/display"

    # The dump and the lists come from the same moment, even if someone is adding a photo.
    psql -X -q -A -t -v ON_ERROR_STOP=1 -v tools="$tools" -v work="$work" <<'SQL'
BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT pg_export_snapshot() AS snapshot \gset
\setenv SNAPSHOT :snapshot
\! pg_dump --format=custom --snapshot="$SNAPSHOT" --file="$WORK/database.dump" && touch "$WORK/dumped"
\cd :tools
\o :work/tables.txt
\i contents.sql
\o :work/photos.sha256
\i photos.sql
\o
COMMIT;
SQL
    [[ -e $work/dumped && -s $work/tables.txt ]] || { echo 'The database could not be copied.' >&2; return 1; }
    rm "$work/dumped"
    cp "$settings" "$work/settings.yaml"
    name=$(date +%F_%H-%M-%S)

    # Photos never change after they are saved, so only new ones are copied.
    local photo problems=0
    while read -r _ photo; do
        [[ -e $backups/photos/$photo ]] && continue
        cp "$photos/$photo" "$backups/photos/$photo.unfinished" && mv "$backups/photos/$photo.unfinished" "$backups/photos/$photo" || problems=1
    done < "$list"
    if [[ -s $list ]] && ! (cd "$backups/photos" && sha256sum --check --quiet "$list"); then problems=1; fi
    [[ $problems == 0 ]] && touch "$work/complete"
    mv "$work" "$backups/$name"
    if [[ $problems != 0 ]]; then
        echo "Saved $name, but some photos are missing or damaged." >&2
        return 1
    fi

    # Older copies are removed only after a good one.
    local old
    while read -r old; do rm -rf "$old"; done < <(finished | head -n "-$keep")
    echo "Saved $name: $(wc -l < "$backups/$name/tables.txt") tables and $(wc -l < "$backups/$name/photos.sha256") photo files."
}

healthy() {
    local last
    last=$(finished | tail -n 1)
    [[ -n $last && -e $last/complete && -n $(find "$last" -maxdepth 0 -mmin -2160) ]]
}

case ${1:-nightly} in
    now) save ;;
    healthy) healthy ;;
    nightly)
        trap 'exit 0' TERM INT
        while true; do
            last=$(finished | tail -n 1)
            last=${last##*/}
            pause=300
            # At the first start, and then after 02:15 each night.
            if [[ -z $last || ( ${last%%_*} < $(date +%F) && $(date +%H%M) > 0214 ) ]]; then
                bash "$0" now || pause=3600
            fi
            sleep "$pause" &
            wait $!
        done
        ;;
    *) echo 'Use: backup.sh [now|healthy]' >&2; exit 2 ;;
esac
