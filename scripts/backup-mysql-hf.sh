#!/usr/bin/env bash
# Encrypted dump, twice a day, of the MySQL in scripts/stack-oracle-mysql.yml to a private Hugging Face bucket.
#
# Setup on the MySQL machine, once:
#   sudo apt install -y zstd age
#   curl -LsSf https://astral.sh/uv/install.sh | sh && ~/.local/bin/uv tool install huggingface_hub
#   Create the PRIVATE bucket at https://huggingface.co/new-bucket
#   age-keygen -pq=false -o backup-key.txt     On your own computer, not here (Ubuntu 22.04 has an old age: no -pq keys).
#                                  Lose this key and no backup can be opened.
#   backup.env next to this repo's db.env, chmod 600:
#     HF_TOKEN=hf_...                fine-grained token with write access to this one bucket only
#     HF_BUCKET=your-user/kira-db-backup
#     AGE_RECIPIENT=age1...          the PUBLIC key age-keygen printed
#     KEEP=1                         optional, backups kept
#   crontab -e:  30 7,19 * * * bash /path/to/kira-app/scripts/backup-mysql-hf.sh >> $HOME/backup-mysql.log 2>&1
#   (07:30 and 19:30 UTC = 14:30 and 02:30 in Vietnam)
#
# Restore, into a second database so nothing live is overwritten (also how to test a backup):
#   docker exec kira-mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -e "create database kira_restore"'
#   hf buckets cp "hf://buckets/$HF_BUCKET/FILE" - | age -d -i backup-key.txt | zstd -d |
#     docker exec -i kira-mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot kira_restore'
#
# ponytail: one full mysqldump per run, restored on one thread. Use mysqlsh util.dumpSchemas if it takes too long.
set -euo pipefail
export PATH="$HOME/.local/bin:$PATH"

cd "$(dirname "$0")/.."
set -a
. "${BACKUP_ENV:-./backup.env}"
set +a
: "${HF_TOKEN:?}" "${HF_BUCKET:?}" "${AGE_RECIPIENT:?}"
KEEP="${KEEP:-1}"
[[ "$KEEP" =~ ^[1-9][0-9]*$ ]] || { echo "KEEP must be 1 or more" >&2; exit 1; }

dir="${BACKUP_DIR:-$HOME/kira-backup}"
mkdir -p "$dir"
umask 077
exec 9>"$dir/lock"
flock -n 9 || { echo "Another backup is still running" >&2; exit 1; }

name="kira-$(date -u +%Y%m%dT%H%M%SZ).sql.zst.age"
new="$dir/new.partial"
last="$dir/last.sql.zst.age"
trap 'rm -f "$new"' EXIT

echo "$(date -u +%FT%TZ) dump $name"
docker exec kira-mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysqldump -uroot --single-transaction --quick --no-tablespaces kira' \
  | nice -n 19 zstd -q -c \
  | age -r "$AGE_RECIPIENT" > "$new"

hf buckets cp "$new" "hf://buckets/$HF_BUCKET/$name" --quiet
files="$(hf buckets list "$HF_BUCKET" --quiet)"
grep -qxF "$name" <<< "$files" || { echo "Upload not found in the bucket: $name" >&2; exit 1; }

# A dump that suddenly halves means lost data: keep every old backup until someone has looked.
size=$(stat -c %s "$new")
if [[ -f "$last" ]] && (( size * 2 < $(stat -c %s "$last") )); then
  echo "Dump shrank to $size bytes, old backups not deleted. If this is expected, remove $last" >&2
  exit 1
fi
mv "$new" "$last"

# Only reached after a good upload, so failed runs never use up the old backups.
{ grep -E '^kira-[0-9]{8}T[0-9]{6}Z\.sql\.zst\.age$' <<< "$files" | sort | head -n "-$KEEP"; } | while read -r old; do
  hf buckets rm "$HF_BUCKET/$old" --yes --quiet < /dev/null
done
echo "$(date -u +%FT%TZ) done $size bytes"
