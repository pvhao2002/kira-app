# Runbook · Outbox jobs

P0 has no Operations screen. Deliveries are read and replayed through the admin API (ADMIN role), from a machine
that can reach the admin host. Every call needs your logged-in `SL_ADMIN` session cookie and the CSRF pair.

```sh
HOST=https://admin.smartlife.kira.id.vn
JAR=$(mktemp)

# 1. CSRF cookie, then log in (password read from a prompt, never typed on the command line)
curl -s -c "$JAR" "$HOST/api/v1/admin/auth/csrf" >/dev/null
XSRF=$(awk '$6=="XSRF-TOKEN"{print $7}' "$JAR")
read -rs -p "Password: " PW; echo
jq -n --arg e "you@example.com" --arg p "$PW" '{email:$e,password:$p}' |
  curl -s -b "$JAR" -c "$JAR" -H "X-XSRF-TOKEN: $XSRF" -H 'Content-Type: application/json' \
       --data @- "$HOST/api/v1/admin/auth/login" >/dev/null
unset PW
XSRF=$(awk '$6=="XSRF-TOKEN"{print $7}' "$JAR")   # rotated at login

# 2. List dead deliveries (state = PENDING | DONE | DEAD; page from 0, size <= 100)
curl -s -b "$JAR" "$HOST/api/v1/admin/jobs?state=DEAD&size=50" | jq '.items[] | {id, type, consumer, attempts, lastError}'

# 3. Replay one dead delivery. Re-use the same key if you retry this exact command.
curl -s -b "$JAR" -X POST -H "X-XSRF-TOKEN: $XSRF" -H "Idempotency-Key: $(uuidgen)" \
     "$HOST/api/v1/admin/jobs/<id>/retry" | jq

# 4. Log out and remove the cookie jar
curl -s -b "$JAR" -X POST -H "X-XSRF-TOKEN: $XSRF" "$HOST/api/v1/admin/auth/logout"; rm -f "$JAR"
```

## What the states mean
- `PENDING` — waiting or retrying. Backoff 10 s, 1 min, 5 min, 30 min, 2 h (±20 %), never sooner than a consumer's
  `Retry-After`. A lease lasts 60 s; a crashed worker's delivery is picked up again after that.
- `DONE` — handled.
- `DEAD` — a permanent error, or 6 failed attempts. `lastError` says why. Fix the cause first, then replay: replay
  resets `attempts` to 0 and runs it now.

Directly in the database (on kira-app), read-only:

```sh
docker exec smart-life-db psql -U sl_backup -d smartlife -c \
  "select consumer, state, count(*), min(next_run_at) from event_delivery group by 1, 2 order by 1, 2"
```
