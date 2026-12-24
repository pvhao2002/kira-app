#!/usr/bin/env bash
# Puts nginx.conf of this folder on the nginx of this server, next to the sites of the other apps. Run as root, as often
# as you like: nginx is only reloaded when something changed, and a site that it does not accept is taken back.
set -euo pipefail
cd "$(dirname "$0")"
etc=${NGINX_DIR:-/etc/nginx}
test=${NGINX_TEST:-nginx -t}
reload=${NGINX_RELOAD:-systemctl reload nginx}
site=$etc/sites-available/kira-2sspeed
link=$etc/sites-enabled/kira-2sspeed

other=$(grep -RlE 'server_name[^;]*speed\.kira\.id\.vn' "$etc/sites-enabled" "$etc/conf.d" 2>/dev/null | grep -vxF "$link" || true)
if [[ -n $other ]]; then
  echo "speed.kira.id.vn is already in $other" >&2
  exit 1
fi
if [[ -e $link ]] && cmp -s nginx.conf "$site"; then
  echo "The site is up to date"
  exit 0
fi

old=$(mktemp)
trap 'rm -f "$old"' EXIT
had=$([[ -e $site ]] && echo yes || echo no)
[[ $had == no ]] || cp "$site" "$old"
install -m 644 nginx.conf "$site"
ln -sfn "$site" "$link"
if ! $test; then
  if [[ $had == yes ]]; then install -m 644 "$old" "$site"; else rm -f "$link" "$site"; fi
  echo "nginx does not accept the site; everything is as it was" >&2
  exit 1
fi
$reload
echo "The site is in place"
