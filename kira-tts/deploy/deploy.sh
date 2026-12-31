# Runs on kira-24gb: puts the package /tmp/kira-tts-$SHA.tgz live, or goes back to what was running.
# Called by .github/workflows/deploy-kira-tts.yml. Its output is public: print no settings.
set -euo pipefail
cd ~
since=0

tag() { for image in server worker; do docker tag "kira-tts-$image:$1" "kira-tts-$image:$2"; done; }
server() { docker compose -f compose.server.yml "$@"; }
worker() { docker compose --env-file worker.env -f compose.worker.yml -f compose.worker.local.yml "$@"; }
start() {  # chained with &&, because set -e does not work inside a condition
  (cd ~/kira-tts/deploy && server up -d --no-build && worker up -d --no-build) && since=$(date +%s)
}
healthy() {  # the page answers, and this machine's worker has asked the server for work since the start
  for _ in $(seq 50); do
    # Asked of the database, because the API needs the login. Works for the version before too, when going back.
    if curl -fsSL -m 5 -o /dev/null http://127.0.0.1:8095/ 2>/dev/null && docker exec kira-tts-server python -c "
import sqlite3, sys
seen = sqlite3.connect('/data/tts.db').execute('select seen from workers where name = ?', ('kira-24gb',)).fetchone()
sys.exit(not (seen and seen[0] > $since))" 2>/dev/null
    then return 0; fi
    sleep 3
  done
  return 1
}

rm -rf kira-tts.new && mkdir kira-tts.new
tar xzf "/tmp/kira-tts-$SHA.tgz" -C kira-tts.new --strip-components=1
rm -f "/tmp/kira-tts-$SHA.tgz"
cp -p kira-tts/deploy/server.env kira-tts/deploy/worker.env kira-tts.new/deploy/
if ! grep -q '^PAGE_PASSWORD=.' kira-tts/deploy/server.env; then
  echo "::error::PAGE_PASSWORD is missing in ~/kira-tts/deploy/server.env (kira-tts/deploy/README.md). Nothing was changed."
  exit 1
fi

# Build first: the running containers do not notice, and a failed build changes nothing.
tag local previous
if ! (cd kira-tts.new/deploy && server build -q && worker build -q); then
  tag previous local
  echo "::error::Build failed, nothing was changed."
  exit 1
fi

for file in Dockerfile uv.lock deploy/fetch_model.py deploy/compose.worker.yml src/kira_tts/worker.py src/kira_tts/audio.py; do
  if ! cmp -s "kira-tts/$file" "kira-tts.new/$file"; then
    echo "::warning::$file changed: update the workers on Kira VPS and kira-app by hand (kira-tts/deploy/README.md)."
  fi
done

for file in Dockerfile uv.lock deploy/compose.painter.yml src/kira_tts/painter.py; do
  if ! cmp -s "kira-tts/$file" "kira-tts.new/$file"; then
    echo "::warning::$file changed: update the painters on all three machines by hand (kira-tts/deploy/README.md)."
    break
  fi
done

rm -rf kira-tts.previous && mv kira-tts kira-tts.previous && mv kira-tts.new kira-tts
if start && healthy; then
  docker image prune -f > /dev/null
  echo "Deployed $SHA"
  exit 0
fi

(cd kira-tts/deploy && server ps -a && worker ps -a && server logs --tail 20 && worker logs --tail 20) || true
rm -rf kira-tts.failed && mv kira-tts kira-tts.failed && mv kira-tts.previous kira-tts
tag previous local
start && healthy && echo "::error::$SHA did not start. The previous version is running again; the failed one is in ~/kira-tts.failed." \
  || echo "::error::$SHA did not start, and neither did the previous version. Look at kira-24gb now."
exit 1
