#!/usr/bin/env bash
# Keeps the forecast, the weather along a drive and the radar pictures of other countries on the second server (worker.sh) on the newest `main`, as app-deploy.sh does
# with the app: what the app asks and what these answer have to fit together. Every 10 minutes (stormcentral-worker-update.timer).
#
# A new version is built beside the running one and tried on ports of its own. Only one that answers there takes the
# place of the other, and if it doesn't answer in that place either, the one before comes back. Most commits change
# none of them: then nothing is restarted.
set -euo pipefail
CONF=${CONF:-/etc/stormcentral/worker.env}
SRC=${SRC:-/usr/local/lib/stormcentral-code}
FC=${FC:-/usr/local/lib/stormcentral-forecast}
FC_DATA=${FC_DATA:-/var/lib/stormcentral-forecast}
FC_USER=${FC_USER:-stormcentral-forecast}
EU=${EU:-/usr/local/lib/stormcentral-europe}
EU_USER=${EU_USER:-stormcentral-europe}
BRANCH=main
# shellcheck disable=SC1090
if [ -f "$CONF" ]; then . "$CONF"; fi
exec 9>"${LOCK:-/run/stormcentral-worker-update.lock}"
flock -n 9 || exit 0

sha=$(git -C "$SRC" ls-remote origin "refs/heads/$BRANCH" 2>/dev/null | cut -f1) || sha=""
[ -n "$sha" ] || { echo "Couldn't reach GitHub; trying again next time."; exit 0; }
[ "$sha" != "$(cat "$FC/updated" 2>/dev/null)" ] || exit 0
# One that didn't work gets another try after an hour, then only when main has moved on.
if [ "$(cat "$FC/failed" 2>/dev/null)" = "$sha" ] && [ -z "$(find "$FC/failed" -mmin +60)" ]; then exit 0; fi
git -C "$SRC" fetch -q --depth 1 origin "$BRANCH"
git -C "$SRC" reset -q --hard FETCH_HEAD
sha=$(git -C "$SRC" rev-parse HEAD)

new=$(mktemp -d)
chmod 755 "$new"
pid=""
trap 'if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; fi; rm -rf "$new"' EXIT
fail() { echo "$1; what runs stays."; echo "$sha" >"$FC/failed"; exit 1; }
answers() { # answers PORT SECONDS
  local n
  for n in $(seq "$2"); do if curl -s -m 2 "http://127.0.0.1:$1/status" | jq -e 'type == "object"' >/dev/null 2>&1; then return 0; fi; sleep 1; done
  return 1
}

for part in serve:forecast-server:8090:8290:stormcentral-forecast drive:drive-server:8091:8291:stormcentral-drive radar:radar-server:8092:8292:stormcentral-europe; do
  IFS=: read -r name from port trial unit <<<"$part"
  at=$FC as=$FC_USER
  if [ "$name" = radar ]; then at=$EU as=$EU_USER; fi
  [ -f "$at/$name.mjs" ] || continue
  (cd "$SRC" && NODE_PATH=$FC/node_modules:$EU/node_modules "$FC/node_modules/.bin/esbuild" "$from/serve.ts" --bundle --platform=node --format=esm --target=node22 --alias:server-only=node:path --outfile="$new/$name.mjs" --log-level=warning) 9>&- || fail "$from of $sha doesn't build"
  if cmp -s "$new/$name.mjs" "$at/$name.mjs"; then continue; fi
  # Drives wait for their roads, and don't run without them.
  if [ "$name" = drive ] && [ ! -s "$FC/roads.bin" ]; then install -m 644 "$new/$name.mjs" "$FC/$name.mjs"; continue; fi
  runuser -u "$as" -- env NODE_ENV=production FORECAST_DIR="$FC_DATA" FORECAST_PORT="$trial" DRIVE_PORT="$trial" DRIVE_ROADS="$FC/roads.bin" RADAR_PORT="$trial" ABROAD_RADAR=opera timeout 60 node "$new/$name.mjs" 9>&- >"$new/said" 2>&1 &
  pid=$!
  answers "$trial" 40 || { tail -n 5 "$new/said"; fail "$from of $sha doesn't answer"; }
  kill "$pid" 2>/dev/null || true
  wait "$pid" 2>/dev/null || true
  pid=""
  cp -p "$at/$name.mjs" "$at/$name.before"
  install -m 644 "$new/$name.mjs" "$at/$name.mjs.new" && mv -f "$at/$name.mjs.new" "$at/$name.mjs"
  systemctl restart "$unit"
  if ! answers "$port" 40; then
    mv -f "$at/$name.before" "$at/$name.mjs"
    systemctl restart "$unit"
    fail "$from of $sha didn't come up"
  fi
  if [ "$name" = serve ]; then systemctl restart stormcentral-forecast-loader; fi
  echo "$from: now running $sha."
done
echo "$sha" >"$FC/updated"
rm -f "$FC/failed"
