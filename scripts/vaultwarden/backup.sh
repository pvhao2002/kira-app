#!/usr/bin/env bash
# Encrypted Vaultwarden backup (database, attachments, keys) to the same private bucket as the MySQL backup.
# Uses HF_TOKEN, HF_BUCKET and AGE_RECIPIENT from ~/kira-db/backup.env.
#   crontab -e:  15 7,19 * * * bash $HOME/vaultwarden/backup.sh >> $HOME/backup-vaultwarden.log 2>&1
#
# Restore into an EMPTY volume, with the container stopped:
#   hf buckets cp "hf://buckets/$HF_BUCKET/FILE" - | age -d -i backup-key.txt |
#     docker run --rm -i -v vaultwarden_data:/data --entrypoint sh vaultwarden/server:1.38.0 -c 'tar -xzf - -C /data && mv /data/db_*.sqlite3 /data/db.sqlite3'
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"
set -a
. "${BACKUP_ENV:-$HOME/kira-db/backup.env}"
set +a
: "${HF_TOKEN:?}" "${HF_BUCKET:?}" "${AGE_RECIPIENT:?}"
KEEP=7   # tiny files, so keep more than the MySQL backup does

umask 077
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
name="vault-$(date -u +%Y%m%dT%H%M%SZ).tar.gz.age"

# The built-in backup gives a consistent copy of the database while the app is running; the live file is left out.
docker exec vaultwarden sh -ec '
  rm -f /data/db_*.sqlite3
  cd /   # the backup command looks for ./data
  /vaultwarden backup >&2
  cd /data
  ls db_*.sqlite3 > /dev/null
  tar -czf - --exclude="./db.sqlite3*" --exclude=./icon_cache --exclude=./tmp .
  rm -f db_*.sqlite3' \
  | age -r "$AGE_RECIPIENT" > "$work/$name"

hf buckets cp "$work/$name" "hf://buckets/$HF_BUCKET/$name" --quiet > /dev/null
files="$(hf buckets list "$HF_BUCKET" --quiet)"
grep -qxF "$name" <<< "$files" || { echo "Upload not found in the bucket: $name" >&2; exit 1; }

# Only reached after a good upload.
{ grep -E '^vault-[0-9]{8}T[0-9]{6}Z\.tar\.gz\.age$' <<< "$files" | sort | head -n "-$KEEP"; } | while read -r old; do
  hf buckets rm "$HF_BUCKET/$old" --yes --quiet < /dev/null
done
echo "$(date -u +%FT%TZ) done $name $(stat -c %s "$work/$name") bytes"
