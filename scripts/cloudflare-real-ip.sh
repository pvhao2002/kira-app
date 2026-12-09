#!/usr/bin/env bash
# Restore the visitor IP behind Cloudflare in host nginx: $remote_addr becomes CF-Connecting-IP, but only when the
# TCP peer is a Cloudflare edge range, so nobody hitting the origin directly can pick their IP.
# Run as root on each host that serves a proxied *.kira.id.vn vhost (EC2, Oracle VPS). Safe to re-run; refresh weekly:
#   echo '17 4 * * 1 root /opt/kira-app/scripts/cloudflare-real-ip.sh' > /etc/cron.d/cloudflare-real-ip
set -euo pipefail
target=/etc/nginx/conf.d/cloudflare-real-ip.conf
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
python3 - "$tmp" <<'PY'
import ipaddress, json, sys, urllib.request
with urllib.request.urlopen('https://api.cloudflare.com/client/v4/ips', timeout=30) as response:
    payload = json.load(response)
assert payload['success']
networks = [str(ipaddress.ip_network(c)) for k in ('ipv4_cidrs', 'ipv6_cidrs') for c in payload['result'][k]]
assert len(networks) >= 10, networks
open(sys.argv[1], 'w').write(''.join(f'set_real_ip_from {n};\n' for n in networks)
                             + 'real_ip_header CF-Connecting-IP;\n')
PY
[ -f "$target" ] && cp -a "$target" "$target.bak"
install -m 644 "$tmp" "$target"
if ! nginx -t; then
    if [ -f "$target.bak" ]; then mv "$target.bak" "$target"; else rm -f "$target"; fi
    exit 1
fi
systemctl reload nginx
