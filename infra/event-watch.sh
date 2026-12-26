#!/usr/bin/env bash
# Invoked once a minute by systemd on the data host. Only aggregate counters leave the host.
set -euo pipefail
umask 077
state_dir="${STATE_DIRECTORY:-/var/lib/pingo-event-watch}"
mkdir -p "$state_dir"
cd "$(dirname "$0")"
state=alert
sample='{"probe_failed":true}'
if result=$(docker exec -i "${PG_CONTAINER:-pingo-db}" psql -U "${PG_USER:-pingo}" -d "${PG_DB:-pingo}" -XqAt -v ON_ERROR_STOP=1 <event-watch.sql) && [[ "$result" == *'|{'* ]]; then
  state=${result%%|*}
  sample=${result#*|}
fi
now=$(date +%s)
previous=ok
sent=0
since=0
last=0
if test -s "$state_dir/status"; then read -r previous sent since last <"$state_dir/status"; fi
if [[ "$state" == delay ]]; then
  if (( since == 0 || now-last > 100 )); then since=$now; fi
  if (( now-since >= 300 )); then state=alert; else state=ok; fi
else
  since=0
fi
printf '%s %s\n' "$state" "$sample"
if [[ "$previous" != "$state" ]] || [[ "$state" == alert && $((now-sent)) -ge 900 ]]; then
  if [[ -n "${EVENT_ALERT_URL:-}" ]]; then
    # Feed URL over stdin so process listings never contain the sink token.
    [[ "$EVENT_ALERT_URL" =~ ^https://[^[:space:]\"\\]+$ ]] || exit 2
    printf 'url = "%s"\n' "$EVENT_ALERT_URL" | curl --config - -fsS -o /dev/null --max-time 10 --proto '=https' \
      -H 'Content-Type: application/json' --data "{\"service\":\"pingo-events\",\"state\":\"$state\",\"metrics\":$sample}"
  fi
  sent=$now
fi
printf '%s %s %s %s\n' "$state" "$sent" "$since" "$now" > "$state_dir/status.new"
mv "$state_dir/status.new" "$state_dir/status"
[[ "$state" == ok ]]
