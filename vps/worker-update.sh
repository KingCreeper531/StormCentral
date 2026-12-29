#!/usr/bin/env bash
# Keeps the forecast, the weather along a drive and the radar pictures of other countries on the second server
# (worker.sh) on the newest `main`, as app-deploy.sh does with the app: what the app asks and what these answer have to fit together. Every 10 minutes (stormcentral-worker-update.timer).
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

# What goes wrong is kept, the newest reason with the time it began, until an update goes through: `stormcentral-line` shows it.
new=$(mktemp -d)
chmod 755 "$new"
pid=""
ended() {
  local code=$?
  if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; fi
  rm -rf "$new"
  if [ "$code" = 0 ]; then return; fi
  echo "${WHY:-git or the build ended with $code (journalctl -u stormcentral-worker-update -n 20)}" >"$FC/update-fails.new"
  if [ -s "$FC/update-fails" ]; then touch -r "$FC/update-fails" "$FC/update-fails.new"; fi
  mv -f "$FC/update-fails.new" "$FC/update-fails"
}
trap ended EXIT
# systemd stops a run that takes too long. (Without this, the end above would see a 0.)
trap 'WHY="it took too long, or was stopped"; exit 143' TERM INT HUP

# Where a program is, and as whom it runs: sets `at` and `as`.
place() { if [ "$1" = radar ]; then at=$EU as=$EU_USER; else at=$FC as=$FC_USER; fi; }

# A run that ended by force between putting a version in its place and hearing it answer: nobody knows whether that one
# works, so the one before comes back, and then the update begins anew.
if [ -s "$FC/swapping" ]; then
  read -r name unit <"$FC/swapping"
  place "$name"
  if [ -s "$at/$name.before" ]; then mv -f "$at/$name.before" "$at/$name.mjs"; fi
  rm -f "$FC/updated"
  systemctl restart "$unit" || true
  rm -f "$FC/swapping"
  echo "The last update was broken off: the version before it runs again."
fi

from=$(git -C "$SRC" remote get-url origin 2>/dev/null) || from=https://github.com/KingCreeper531/StormCentral.git
sha=$(git ls-remote "$from" "refs/heads/$BRANCH" 2>/dev/null | cut -f1) || sha=""
[ -n "$sha" ] || { echo "Couldn't reach GitHub; trying again next time."; exit 0; }
touch "$FC/looked"
[ "$sha" != "$(cat "$FC/updated" 2>/dev/null)" ] || { rm -f "$FC/update-fails"; exit 0; }
# One that didn't work gets another try after an hour, then only when main has moved on.
if [ "$(cat "$FC/failed" 2>/dev/null)" = "$sha" ] && [ -z "$(find "$FC/failed" -mmin +60)" ]; then exit 0; fi
# A git that was killed leaves locks behind; nobody else works in this folder now. Whatever else is wrong with it: a new one.
find "$SRC/.git" -name '*.lock' -delete 2>/dev/null || true
if ! { git -C "$SRC" fetch -q --depth 1 origin "$BRANCH" && git -C "$SRC" reset -q --hard FETCH_HEAD; } 9>&-; then
  rm -rf "$SRC.new"
  git clone -q --depth 1 -b "$BRANCH" "$from" "$SRC.new" 9>&-
  rm -rf "$SRC"
  mv "$SRC.new" "$SRC"
fi
sha=$(git -C "$SRC" rev-parse HEAD)

fail() { WHY=$1; echo "$1; what runs stays."; echo "$sha" >"$FC/failed"; exit 1; }
answers() { # answers PORT SECONDS
  local n
  for n in $(seq "$2"); do if curl -s -m 2 "http://127.0.0.1:$1/status" | jq -e 'type == "object"' >/dev/null 2>&1; then return 0; fi; sleep 1; done
  return 1
}

# The line's command and this script itself, whole and only when bash can read them. (This one runs on from the old
# file.) Before the programs: one that can't be built mustn't keep these back.
for tool in line:stormcentral-line worker-update:stormcentral-worker-update; do
  if ! cmp -s "$SRC/vps/${tool%:*}.sh" "${BIN:=/usr/local/bin}/${tool#*:}"; then
    bash -n "$SRC/vps/${tool%:*}.sh" || fail "vps/${tool%:*}.sh of $sha can't be read"
    install -m 755 "$SRC/vps/${tool%:*}.sh" "$BIN/${tool#*:}.new" || fail "vps/${tool%:*}.sh of $sha can't be put in its place"
    mv -f "$BIN/${tool#*:}.new" "$BIN/${tool#*:}"
    echo "vps/${tool%:*}.sh: now that of $sha."
  fi
done

# A radar program that says it's well may still be unable to make a picture, with the memory it has here. (At rest it isn't asked to.)
works() { # works NAME PORT
  answers "$2" 40 || return 1
  [ "$1" != radar ] || curl -s -m 60 "http://127.0.0.1:$2/try" | jq -e '.made == true or .resting == true' >/dev/null 2>&1
}

for part in serve:forecast-server:8090:8290:stormcentral-forecast drive:drive-server:8091:8291:stormcentral-drive radar:radar-server:8092:8292:stormcentral-europe; do
  IFS=: read -r name from port trial unit <<<"$part"
  place "$name"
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
  install -m 644 "$new/$name.mjs" "$at/$name.mjs.new" || fail "$from of $sha can't be put in its place"
  echo "$name $unit" >"$FC/swapping"
  mv -f "$at/$name.mjs.new" "$at/$name.mjs"
  systemctl restart "$unit"
  if ! works "$name" "$port"; then
    mv -f "$at/$name.before" "$at/$name.mjs"
    systemctl restart "$unit"
    rm -f "$FC/swapping"
    fail "$from of $sha didn't come up"
  fi
  rm -f "$FC/swapping"
  if [ "$name" = serve ]; then systemctl restart stormcentral-forecast-loader; fi
  echo "$from: now running $sha."
done
# The services and their limits are the installer's: `stormcentral-line` says when it has newer ones.
if [ "$(cat "$SRC/vps/worker.sh" "$SRC/vps/forecast.sh" "$SRC/vps/europe.sh" | sha256sum)" = "$(cat "$FC/installed" 2>/dev/null)" ]; then rm -f "$FC/newer"; else touch "$FC/newer"; fi
echo "$sha" >"$FC/updated"
rm -f "$FC/failed" "$FC/update-fails"
