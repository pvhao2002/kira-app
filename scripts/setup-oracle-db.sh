#!/usr/bin/env bash
# Sets up the MySQL machine (Ubuntu): Docker, scripts/stack-oracle-mysql.yml, and the twice-daily backup when backup.env exists.
# Safe to run again: it keeps existing passwords, data and cron lines. Run from the repo:  bash scripts/setup-oracle-db.sh
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/.local/bin:$PATH"
command -v apt-get > /dev/null || { echo "This script needs Ubuntu or Debian (apt)" >&2; exit 1; }

# Only what is missing: other apps run here, so never upgrade a package they use.
missing=()
for tool in zstd age openssl curl crontab; do
  command -v "$tool" > /dev/null || missing+=("${tool/crontab/cron}")
done
if (( ${#missing[@]} )); then
  sudo apt-get update -qq
  sudo DEBIAN_FRONTEND=noninteractive NEEDRESTART_SUSPEND=1 apt-get install -y -qq --no-upgrade "${missing[@]}"
fi
command -v docker > /dev/null || { curl -fsSL https://get.docker.com | sudo sh; sudo usermod -aG docker "$USER"; }
command -v uv > /dev/null || curl -LsSf https://astral.sh/uv/install.sh | sh
command -v hf > /dev/null || uv tool install huggingface_hub

if [[ ! -f db.env ]]; then
  # The machine is shared with other apps: size from the memory that is free now, not from the total.
  pool_gb=$(awk '/MemAvailable/ {print int($2 / 1048576 * 0.6)}' /proc/meminfo)
  # No private network yet = reachable from this machine only, never from the internet.
  bind_ip=$(tailscale ip -4 2> /dev/null | head -1 || true)
  (umask 077; cat > db.env <<ENV
DB_ROOT_PASSWORD=$(openssl rand -hex 24)
DB_APP_PASSWORD=$(openssl rand -hex 24)
DB_BIND_IP=${bind_ip:-127.0.0.1}
DB_BUFFER_POOL=$(( pool_gb > 0 ? pool_gb : 1 ))G
ENV
  )
  echo "Created db.env with new random passwords"
fi

sudo docker compose --env-file db.env -f scripts/stack-oracle-mysql.yml up -d --wait --wait-timeout 600
tables=$(sudo docker exec kira-mysql sh -c 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot -Nse "select count(*) from information_schema.tables where table_schema = \"kira\""')
(( tables >= 15 )) || { echo "Schema not loaded: only $tables tables. See: docker logs kira-mysql" >&2; exit 1; }
echo "MySQL is up with $tables tables, listening on $(sed -n 's/^DB_BIND_IP=//p' db.env):3306"

if [[ -f backup.env ]]; then
  chmod 600 backup.env
  (set -a; . ./backup.env; set +a; hf buckets list "$HF_BUCKET" --quiet > /dev/null) \
    || { echo "Cannot open the bucket: check HF_BUCKET and HF_TOKEN in backup.env" >&2; exit 1; }
  job="30 7,19 * * * bash $PWD/scripts/backup-mysql-hf.sh >> $HOME/backup-mysql.log 2>&1"
  { crontab -l 2> /dev/null | grep -vF backup-mysql-hf.sh || true; echo "$job"; } | crontab -
  echo "Backup scheduled at 07:30 and 19:30 server time ($(date +%Z))"
else
  echo "No backup.env yet: backup not scheduled. Create it (see scripts/backup-mysql-hf.sh) and run this again"
fi
