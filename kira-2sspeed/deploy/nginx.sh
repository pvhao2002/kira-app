#!/usr/bin/env bash
# Puts speed.kira.id.vn on this server's nginx and shares the players between the two servers.
# Run as root; safe to run again. A change that nginx does not accept is taken back.
#
#   HERE   letter of this server, the first letter of its room codes: S (Singapore) or M (Milan)
#   PEER   public IP of the other server; empty while there is only this one
#   NGINX_DIR, CERT, KEY, RELOAD   only for deploy/nginx_test.sh
set -euo pipefail
: "${HERE:?S or M}"
PEER=${PEER:-}
NGINX_DIR=${NGINX_DIR:-/etc/nginx}
CERT=${CERT:-/etc/ssl/cloudflare/kira.id.vn.pem}
KEY=${KEY:-/etc/ssl/cloudflare/kira.id.vn.key}
CA=${CA:-/etc/ssl/cloudflare/origin-ca.pem}
RELOAD=${RELOAD:-systemctl reload nginx}
HTTP=${HTTP:-80} HTTPS=${HTTPS:-443}
LOCAL=${LOCAL:-127.0.0.1:4212}      # the UI container, which also leads to the service
BRIDGE=${BRIDGE:-127.0.0.1:4213}    # the other server, as if it were on this machine
PEER_PORT=${PEER_PORT:-443}

[[ $HERE == S || $HERE == M ]] || { echo "HERE must be S or M" >&2; exit 1; }
[[ -z $PEER || $PEER =~ ^[0-9a-fA-F.:]+$ ]] || { echo "PEER must be an IP address" >&2; exit 1; }
[[ -r $CERT && -r $KEY ]] || { echo "No certificate at $CERT" >&2; exit 1; }

site=$NGINX_DIR/sites-available/kira-2sspeed
link=$NGINX_DIR/sites-enabled/kira-2sspeed
mkdir -p "$NGINX_DIR/sites-available" "$NGINX_DIR/sites-enabled"
other=$(grep -RlE 'server_name[^;]*speed\.kira\.id\.vn' "$NGINX_DIR/sites-enabled" "$NGINX_DIR/conf.d" 2>/dev/null | grep -vxF "$link" || true)
[[ -z $other ]] || { echo "Another file already serves speed.kira.id.vn: $other" >&2; exit 1; }

if [[ -n $PEER && ! -s $CA ]]; then
  # The other server shows a Cloudflare origin certificate, which only Cloudflare's own root vouches for.
  tmp=$(mktemp)
  for kind in rsa ecc; do curl -fsS --max-time 20 "https://developers.cloudflare.com/ssl/static/origin_ca_${kind}_root.pem"; echo; done > "$tmp"
  openssl x509 -in "$tmp" -noout
  install -m 644 "$tmp" "$CA" && rm -f "$tmp"
fi

listen() { # port, options: also on IPv6 where the machine has it
  echo "  listen $1${2:+ $2};"
  if [[ -s /proc/net/if_inet6 ]]; then echo "  listen [::]:$1${2:+ $2};"; fi
}

s=$BRIDGE m=$BRIDGE
[[ $HERE == S ]] && s=$LOCAL || m=$LOCAL
if [[ -n $PEER ]]; then
  pool="  # Singapore is three times closer to Vietnam, so it takes new rooms until it is busy or gone; Milan takes the rest.
  server $s max_conns=${MAX_CONNS:-600} max_fails=2 fail_timeout=10s;
  server $m backup;"
  files="  server $LOCAL max_fails=2 fail_timeout=5s;
  server $BRIDGE backup;"
else
  s=$LOCAL m=$LOCAL pool="  server $LOCAL;" files="  server $LOCAL;"
fi

new=$(mktemp)
cat > "$new" <<NGINX
# Written by kira-2sspeed/deploy/nginx.sh: change it there, not here.

map \$http_upgrade \$speed_connection {
  default upgrade;
  '' '';
}

# A room lives on one server, and its code starts with the letter of that server. Whoever names no room yet is shared out.
map \$arg_room \$speed_room {
  default speed_pool;
  ~*^S speed_s;
  ~*^M speed_m;
}

# What the other server sends over has been decided there.
map \$http_x_speed_here \$speed_socket {
  default \$speed_room;
  1 speed_here;
}
map \$http_x_speed_here \$speed_page {
  default speed_files;
  1 speed_here;
}

upstream speed_here {
  server $LOCAL;
}
upstream speed_s {
  server $s;
}
upstream speed_m {
  server $m;
}
upstream speed_pool {
  zone speed_pool 64k;
$pool
}
# Page and files are the same on both servers. This one answers; the other helps out.
upstream speed_files {
$files
}

server {
$(listen "$HTTP")
  server_name speed.kira.id.vn;
  return 301 https://\$host\$request_uri;
}

server {
$(listen "$HTTPS" ssl)
  server_name speed.kira.id.vn;
  ssl_certificate $CERT;
  ssl_certificate_key $KEY;

  proxy_http_version 1.1;
  proxy_set_header Host \$host;
  proxy_set_header Upgrade \$http_upgrade;
  proxy_set_header Connection \$speed_connection;
  proxy_connect_timeout 3s;
  proxy_read_timeout 60s;
  proxy_send_timeout 60s;

  location = /ws {
    proxy_pass http://\$speed_socket;
    proxy_next_upstream error timeout http_502 http_503 http_504;
    access_log off;
  }

  # While one server is being updated it may not have a file that the other one's page asks for.
  location / {
    proxy_pass http://\$speed_page;
    proxy_next_upstream error timeout http_404 http_502 http_503 http_504;
  }
}
NGINX
if [[ -n $PEER ]]; then
  cat >> "$new" <<NGINX

server {
  listen $BRIDGE;
  access_log off;
  location / {
    proxy_pass https://$([[ $PEER == *:* ]] && echo "[$PEER]" || echo "$PEER"):$PEER_PORT;
    proxy_ssl_server_name on;
    proxy_ssl_name speed.kira.id.vn;
    proxy_ssl_verify on;
    proxy_ssl_trusted_certificate $CA;
    proxy_http_version 1.1;
    proxy_set_header Host speed.kira.id.vn;
    proxy_set_header X-Speed-Here 1;
    proxy_set_header Upgrade \$http_upgrade;
    proxy_set_header Connection \$speed_connection;
    proxy_connect_timeout 3s;
    proxy_read_timeout 60s;
    proxy_send_timeout 60s;
  }
}
NGINX
fi

old=
[[ -f $site ]] && old=$(mktemp) && cp -p "$site" "$old"
install -m 644 "$new" "$site"
ln -sfn "$site" "$link"
if ! nginx -t ${NGINX_CONF:+-c "$NGINX_CONF"}; then
  if [[ -n $old ]]; then cp -p "$old" "$site"; else rm -f "$link" "$site"; fi
  echo "nginx did not accept the new site; the old one is back" >&2
  exit 1
fi
$RELOAD
rm -f "$new" ${old:+"$old"}
echo "speed.kira.id.vn is on this server ($HERE)${PEER:+, sharing with $PEER}"
