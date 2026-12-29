#!/usr/bin/env bash
# Notes what is wrong with the app server itself, for the watcher on the other one (vps/trouble-tells.sh), once a minute
# (stormcentral-trouble.timer). One word a line, after the time it was looked at:
#   memory   less than a tenth of it is left
#   disk     a disk the app uses is over 90 % full
#   build    the newest version wouldn't build, didn't come up or can't get through; the one before goes on running
# and, only where our own forecast is installed (vps/setup.sh; a run in use is normally at most about 6 hours old):
#   forecast        it's installed
#   forecast-old    its data is over 9 hours old, or it doesn't answer
#   forecast-load   its last load failed
#   forecast-line   it runs on the second server (vps/line.sh), and nothing comes from there. (With forecast-old beside it:
#                   a watcher that was set up before there was such a line knows only that.)
# Caddy hands the file only to the watcher and to this server itself (vps/setup.sh).
set -uo pipefail
APP=${APP:-/opt/stormcentral/app}
OUT=${TROUBLE_DIR:-/var/lib/stormcentral/trouble}
MEMINFO=${MEMINFO:-/proc/meminfo}
WORKERS=${WORKERS:-/etc/stormcentral/workers.env}
FORECAST_UNIT=${FORECAST_UNIT:-/etc/systemd/system/stormcentral-forecast.service}
mkdir -p "$OUT"
chmod 755 "$OUT"
# How many looks in a row found a load that failed.
looks() {
  local n
  n=$(cat "$OUT/load-fails" 2>/dev/null)
  [[ $n =~ ^[0-9]{1,9}$ ]] || n=0
  echo "$((10#$n))"
}
says=$(
  date +%s
  awk '/^MemTotal:/ { all = $2 } /^MemAvailable:/ { left = $2 } END { if (all && left < all / 10) print "memory" }' "$MEMINFO"
  df -P / "$APP" 2>/dev/null | awk 'NR > 1 && $5 + 0 > 90 { full = 1 } END { if (full) print "disk" }'
  # An update that never gets as far as to note that: when it has failed for half an hour (GitHub can be away for a while),
  # or was cut off for its time (its service notes that as if it were an hour old: setup.sh). While one runs, what is known stays.
  fails=$OUT/update-fails stuck=""
  case $(systemctl is-failed stormcentral-app-deploy.service 2>/dev/null) in
    failed) [ -f "$fails" ] || touch "$fails" ;;
    activating | deactivating) ;;
    *) rm -f "$fails" ;;
  esac
  if [ -n "$(find "$fails" -mmin +30 2>/dev/null)" ]; then stuck=yes; fi
  if [ -f "$APP/failed" ] || [ -n "$stuck" ]; then echo build; fi
  # On the second server (vps/line.sh) it's asked through the line: then this also tells of a line that is down.
  if [ -f "$FORECAST_UNIT" ] || [ -f "$WORKERS" ]; then
    echo forecast
    if [ -f "$WORKERS" ]; then at=8190; else at=8090; fi
    # (Without -f: while it has nothing recent it answers with a 503 that says so.)
    own=$(curl -s -m 5 --max-filesize 100000 "http://127.0.0.1:$at/status" | head -c 100000) || own=""
    if [ -f "$WORKERS" ] && ! jq -e 'type == "object"' <<<"${own:-null}" >/dev/null 2>&1; then
      printf '%s\n' forecast-line forecast-old
      # Nobody knows whether it loads again: one that had failed for long (as long as the watcher waits before it tells) stays.
      [ "$(looks)" -lt 40 ] || echo forecast-load
    else
      jq -e '.ageHours != null and .ageHours <= 9' <<<"${own:-null}" >/dev/null 2>&1 || echo forecast-old
    fi
    if jq -e '.trouble != null' <<<"${own:-null}" >/dev/null 2>&1; then
      echo forecast-load
      echo "$(($(looks) + 1))" 2>/dev/null >"$OUT/load-fails"
    elif jq -e 'type == "object"' <<<"${own:-null}" >/dev/null 2>&1; then rm -f "$OUT/load-fails"; fi
  fi
)
if printf '%s\n' "$says" 2>/dev/null >"$OUT/new" && chmod 644 "$OUT/new" && mv -f "$OUT/new" "$OUT/status"; then exit 0; fi
# Not a byte is left on the disk, and that's what has to be told: written over what the old file has, which takes no room.
# (Filled up with empty lines, so that nothing of the old one stays behind it.)
rm -f "$OUT/new"
printf '%s\n%200s' "$says" "" | tr ' ' '\n' | head -c 200 | dd of="$OUT/status" conv=notrunc status=none
