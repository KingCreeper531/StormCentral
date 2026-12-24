#!/usr/bin/env bash
# Notes what is wrong with the app server itself, for the watcher on the other one (vps/trouble-tells.sh), once a minute
# (stormcentral-trouble.timer). One word a line, after the time it was looked at:
#   memory   less than a tenth of it is left
#   disk     a disk the app uses is over 90 % full
#   build    the newest version wouldn't build or didn't come up; the one before goes on running
# and, only where our own forecast is installed (vps/setup.sh; forecast-server/README.md says what is normal):
#   forecast        it's installed
#   forecast-old    its data is over 9 hours old, or it doesn't answer
#   forecast-load   its last load failed
# Caddy hands the file only to the watcher and to this server itself (vps/setup.sh).
set -uo pipefail
APP=${APP:-/opt/stormcentral/app}
OUT=${TROUBLE_DIR:-/var/lib/stormcentral/trouble}
MEMINFO=${MEMINFO:-/proc/meminfo}
FORECAST_UNIT=${FORECAST_UNIT:-/etc/systemd/system/stormcentral-forecast.service}
mkdir -p "$OUT"
chmod 755 "$OUT"
{
  date +%s
  awk '/^MemTotal:/ { all = $2 } /^MemAvailable:/ { left = $2 } END { if (all && left < all / 10) print "memory" }' "$MEMINFO"
  df -P / "$APP" 2>/dev/null | awk 'NR > 1 && $5 + 0 > 90 { full = 1 } END { if (full) print "disk" }'
  if [ -f "$APP/failed" ]; then echo build; fi
  if [ -f "$FORECAST_UNIT" ]; then
    echo forecast
    # (Without -f: while it has nothing recent it answers with a 503 that says so.)
    says=$(curl -s -m 5 http://127.0.0.1:8090/status) || says=""
    jq -e '.ageHours != null and .ageHours <= 9' <<<"${says:-null}" >/dev/null 2>&1 || echo forecast-old
    if jq -e '.trouble != null' <<<"${says:-null}" >/dev/null 2>&1; then echo forecast-load; fi
  fi
} >"$OUT/new"
chmod 644 "$OUT/new"
mv -f "$OUT/new" "$OUT/status"
