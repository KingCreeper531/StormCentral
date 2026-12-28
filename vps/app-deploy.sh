#!/usr/bin/env bash
# Keeps the self-hosted web app on the newest `main` (stormcentral-app-deploy.timer
# runs it every 5 minutes; vps/setup.sh runs it once). When main has moved, it
# builds the new version beside the running one, swaps it in, and checks
# /api/health: a version that doesn't come up is rolled back, and a commit that
# won't build is tried once more after an hour, then not until main moves on (or with --force).
#
# A page opened before an update, or one Cloudflare still shows (next.config.ts), asks for files only its own version
# has. So every version's files under /_next/static stay for three days after it was replaced: each build's own are
# kept in /opt/stormcentral/app/static/<sha> (hard links, so they take no space twice) and linked into the version
# that runs. The files in public/places have a checksum in their names as well and go the same way, once for each set of
# them (app/places/<git's checksum of the folder>): they only change with new lists.
#
# The running version is /opt/stormcentral/app/current (a link into releases/);
# the newest three releases are kept for rolling back by hand:
#   sudo ln -sfn /opt/stormcentral/app/releases/<sha> /opt/stormcentral/app/current && sudo systemctl restart stormcentral-app
# That lasts until main moves on. To stay there longer, no updates (vps/setup.sh turns them on again, and updates at once):
#   sudo systemctl disable --now stormcentral-app-deploy.timer
set -euo pipefail
# The clone runs as the service user, and git (2.5x) refuses to start in a folder that user can't read: setup.sh run
# from root's home, or a CI checkout ("fatal: Invalid path ... Permission denied"). Start somewhere everyone can.
cd /

REPO=${STORMCENTRAL_REPO:-https://github.com/KingCreeper531/StormCentral.git}
BRANCH=${STORMCENTRAL_BRANCH:-main}
APP=/opt/stormcentral/app
KEPT=$APP/static
PLACES=$APP/places
SVC_USER=stormcentral
ENV_FILE=/etc/stormcentral/app.env
PORT=${APP_PORT:-3000}

# Only root's: whoever can open it can hold it, and no update would ever come. What runs as the app's user doesn't get it
# either (9>&-), or something left running there would hold it.
lock=/run/stormcentral-app-deploy.lock
(umask 077 && : >>"$lock")
chmod 600 "$lock"
exec 9>>"$lock"
runuser() { command runuser "$@" 9>&-; }
nice() { command nice "$@" 9>&-; }
if ! flock -n 9; then
  if [ "${1:-}" != --force ]; then
    # None takes longer than 90 minutes. Something hangs then, and this failure tells the owner (trouble.sh).
    [ -n "$(find "$lock" -mmin +120)" ] || exit 0
    echo "Another update has been running for over two hours, so this one can't."
    exit 1
  fi
  echo "Another update is running already; waiting for it to finish (a few minutes, 20 at most)."
  flock -w "${WAIT_SECONDS:-1200}" 9 || { echo "It's still running, so this one did nothing."; exit 1; }
fi
touch "$lock" # since when it's held
# Ubuntu's updates may be replacing what a build uses: it comes after them, at the timer's next round.
if [ "${1:-}" != --force ]; then
  case $(systemctl is-active apt-daily-upgrade.service 2>/dev/null || true) in activating | active | reloading) exit 0 ;; esac
fi
# Everything under $APP belongs to the user the web app runs as. Whoever got into the app could put a link there, and root
# would write, or give away, what it points to. So these run as that user from here on, whoever calls them, and nothing
# in this script writes there in any other way (tested in scripts/app-deploy.test.ts).
for tool in cat cp du find ln mkdir mv rm touch; do
  eval "$tool() { runuser -u \"\$SVC_USER\" -- $tool \"\$@\"; }"
done
# The commit noted in a file there, or nothing. Root reads it: these are asked every five minutes, and each command run as
# that user is a line in the server's log. Opened once: never through a link, and a pipe isn't waited for. Nothing but what a
# commit's name has comes out, so it can be shown and compared.
noted() { dd if="$1" iflag=nofollow,nonblock bs=100 count=1 status=none 2>/dev/null | head -n 1 | tr -cd 'a-z0-9 ' || true; }
# write FILE "Its one line": put in its place whole, also over one that isn't the user's.
write() { runuser -u "$SVC_USER" -- sh -c 'printf "%s\n" "$2" >"$1.new" && mv -Tf "$1.new" "$1"' sh "$1" "$2"; }
# room MB: whether that much of the disk is free. built: the versions that finished building, the newest first.
room() { [ "$(df --output=avail -BM "$APP" | tail -n 1 | tr -dc 0-9)" -ge "$1" ]; }
built() { find "$APP/releases" -mindepth 2 -maxdepth 2 -name .built -printf '%T@ %h\n' | sort -rn | cut -d' ' -f2-; }
if [ ! -d "$APP/releases" ] || [ ! -d "$KEPT" ] || [ ! -d "$PLACES" ]; then mkdir -p "$APP/releases" "$KEPT" "$PLACES"; fi

sha=$(git ls-remote "$REPO" "refs/heads/$BRANCH" | cut -f1) || sha=""
force=${1:-}
if [ -z "$sha" ]; then
  echo "Couldn't reach GitHub; trying again next time."
  # Somebody who asked for it is told that nothing was done.
  if [ "$force" = --force ]; then exit 1; else exit 0; fi
fi
[ "$force" != --force ] && [ "$sha" = "$(noted "$APP/deployed")" ] && exit 0
# A commit that wouldn't build gets one more try after an hour: in a storm, a build may only have run out of memory.
again=""
if [ "$force" != --force ]; then
  case "$(noted "$APP/failed")" in
    "$sha") if [ -z "$(command find "$APP/failed" -mmin +60)" ]; then exit 0; fi; again=" again" ;;
    "$sha again") exit 0 ;;
  esac
fi

rel=$APP/releases/$sha
if [ ! -f "$rel/.built" ]; then
  # A version takes 1.3 GB, and what is built must not fill the disk under everything else here. Asked before anything
  # pauses for it: with a full disk, our own radar map would be stopped every five minutes for nothing. When room is short,
  # the oldest of the three versions goes first; the running one and one to go back to stay.
  if ! room 2000; then
    built | tail -n +3 | while read -r old; do
      if [ "$old" != "$(readlink -f "$APP/current")" ]; then rm -rf "$old"; fi
    done
    if ! room 2000; then
      echo "Less than 2 GB of disk is free, too little to build $sha; trying again next time."
      exit 1
    fi
  fi
  echo "Building $sha"
  # Building takes about 2.2 GB, more than there is beside our own radar map. The map pauses for those minutes, and the app
  # shows NOAA's. It goes on when this script is through, however that ends (ExecStopPost in setup.sh, and the trap for a
  # run by hand), unless somebody switched it off meanwhile (systemctl disable).
  # The chance of rain in the next hour pauses too: its timer, and a run that's under way. It's gone from the map 15 minutes
  # after its scan, so one run comes before the pause (20 seconds as a rule), and one after it rather than at the timer's
  # next round. Neither can hold up an update or make it fail: after a minute it's stopped like any other run.
  paused=()
  for unit in stormcentral-mosaic stormcentral-next-hour.timer; do
    if systemctl is-active -q "$unit" 2>/dev/null; then paused+=("$unit"); fi
  done
  if [ "${#paused[@]}" -gt 0 ]; then
    go_on() {
      local u
      for u in "${paused[@]}"; do
        if systemctl is-enabled -q "$u"; then
          systemctl start --no-block "$u" || true
          if [ "$u" = stormcentral-next-hour.timer ]; then systemctl start --no-block stormcentral-next-hour.service || true; fi
        fi
      done
    }
    case " ${paused[*]} " in *" stormcentral-next-hour.timer "*) timeout -k 5 60 systemctl start stormcentral-next-hour.service 2>/dev/null || true ;; esac
    trap go_on EXIT
    systemctl stop "${paused[@]}" stormcentral-next-hour.service 2>/dev/null || true
  fi
  rm -rf "$rel"
  if ! { runuser -u "$SVC_USER" -- git clone -q --depth 20 -b "$BRANCH" "$REPO" "$rel" && runuser -u "$SVC_USER" -- git -C "$rel" checkout -q "$sha"; }; then
    rm -rf "$rel"
    echo "Couldn't get $sha from GitHub (or it was stopped for its memory); trying again next time."
    exit 1
  fi
  # What the compiler kept of the version before: the same files in two thirds of the time and with 250 MB less memory
  # (measured on two cores). Moved, not copied (200 MB): after a build that fails, the next one starts from nothing.
  cache=.next/cache/turbopack
  if [ -d "$APP/current/$cache" ] && [ "$(du -sm "$APP/current/$cache" | cut -f1)" -lt 600 ]; then
    runuser -u "$SVC_USER" -- mkdir -p "$rel/.next/cache" && mv "$APP/current/$cache" "$rel/$cache" || echo "Couldn't take the compiler's cache along; building without it."
  fi
  # Built at low priority beside the running version; NEXT_DEPLOYMENT_ID makes open pages reload after the swap
  # instead of mixing old and new code.
  # The settings read the way systemd reads them for the running app (quotes dropped, nothing expanded),
  # so NEXT_PUBLIC_* values built into the pages match. The build has no use for the key that signs push messages.
  settings=()
  while IFS= read -r line || [ -n "$line" ]; do
    [[ $line =~ ^[[:space:]]*([A-Za-z_][A-Za-z0-9_]*)=(.*)$ ]] || continue
    k=${BASH_REMATCH[1]} v=${BASH_REMATCH[2]}
    [ "$k" != PUSH_PRIVATE_KEY ] || continue
    if [[ $v =~ ^\"(.*)\"$ || $v =~ ^\'(.*)\'$ ]]; then v=${BASH_REMATCH[1]}; fi
    settings+=("$k=$v")
  done <"$ENV_FILE"
  as_app() { nice -n 10 runuser -u "$SVC_USER" -- env "$@"; }
  # The same with what "build" has (below). Every user here can read the command lines of all processes, and there are keys
  # among the settings: they go through a pipe, so nothing is left lying about either, however the build ends.
  build_as_app() {
    # shellcheck disable=SC2016 # expanded by the inner bash
    nice -n 10 runuser -u "$SVC_USER" -- bash -c '
      n=$1; shift
      while IFS= read -r -d "" setting; do export "$setting"; n=$((n - 1)); done <&3
      exec 3<&-
      [ "$n" = 0 ] || { echo "The settings for the build got lost on the way." >&2; exit 1; }
      exec "$@"' bash "${#build[@]}" "$@" 3< <(printf '%s\0' "${build[@]}")
  }
  # No outside package runs a script of its own while it's installed: this user can read the app's keys. None of those
  # the web app uses needs to. The app's own (postinstall in package.json) runs after it.
  # The types are checked before the build, in a process of its own: inside the build, the compiler keeps its memory
  # meanwhile, and the two take 2.7 GB together. One after the other they take 2 GB. A type error stops the update either way.
  build=("${settings[@]}" NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 NEXT_DEPLOYMENT_ID="$sha")
  if ! (cd "$rel" &&
    as_app NODE_ENV=production npm ci --ignore-scripts --include=dev --no-audit --no-fund --loglevel=error &&
    as_app NODE_ENV=production npm run --silent postinstall &&
    build_as_app npx next typegen &&
    as_app NODE_ENV=production NODE_OPTIONS=--max-old-space-size=1500 npx tsc -p tsconfig.build.json --noEmit --incremental false &&
    build_as_app env TYPES_CHECKED=1 npx next build); then
    # Not kept: a failed build is a whole checkout with its node_modules.
    rm -rf "$rel"
    write "$APP/failed" "$sha$again"
    echo "Build of $sha failed; still running $(noted "$APP/deployed" | grep . || echo nothing)."
    exit 1
  fi
  write "$rel/.deploy.env" "DEPLOYMENT_VERSION=$sha"
  touch "$rel/.built"
fi
# The version to go back to if this one doesn't come up (none on the very first install).
prev=""
[ -L "$APP/current" ] && prev=$(readlink -f "$APP/current")
[ "$prev" = "$rel" ] && prev=""

# Which set of files in public/places a version came with. Nothing for one that had none.
places_of() { runuser -u "$SVC_USER" -- git -C "$APP/releases/$1" rev-parse -q --verify HEAD:public/places 2>/dev/null || true; }

# Each version's own files, taken before any other version's are linked in beside them (below). Versions built before
# this script did that are taken in the first time it runs.
for r in "$APP"/releases/*/; do
  r=${r%/} own=$KEPT/$(basename -- "$r")
  if [ -f "$r/.built" ] && [ ! -f "$r/.kept" ]; then
    mkdir -p "$own" && cp -al --update=none "$r/.next/static/." "$own/" && touch "$own" "$r/.kept" || echo "Couldn't keep the files of $(basename -- "$r")."
  fi
  own=$(places_of "$(basename -- "$r")")
  if [ -f "$r/.built" ] && [ -n "$own" ] && [ ! -d "$PLACES/$own" ]; then
    rm -rf "$PLACES/.new"
    cp -al "$r/public/places" "$PLACES/.new" && touch "$PLACES/.new" && mv -T "$PLACES/.new" "$PLACES/$own" || echo "Couldn't keep the places of $(basename -- "$r")."
  fi
done
# Three days from now for the version that ran until now: the one running, and the one deployed last if somebody went
# back to an older one by hand. Older than that, they go, unless the version itself is still here to go back to.
in_use() {
  local places
  if [ -n "$1" ] && [ -d "$KEPT/$1" ]; then touch "$KEPT/$1"; fi
  if [ -n "$1" ] && places=$(places_of "$1") && [ -d "$PLACES/${places:-none}" ]; then touch "$PLACES/$places"; fi
}
in_use "$(basename -- "$prev")"
in_use "$(noted "$APP/deployed")"
in_use "$sha"
find "$KEPT" -mindepth 1 -maxdepth 1 -mmin +4320 | while read -r own; do
  if [ ! -d "$APP/releases/$(basename -- "$own")" ]; then rm -rf "$own"; fi
done
here=$(for r in "$APP"/releases/*/; do places_of "$(basename -- "$r")"; done)
find "$PLACES" -mindepth 1 -maxdepth 1 -mmin +4320 | while read -r own; do
  # (--: that user names these folders, and a name can look like an option.)
  if ! grep -qxF -- "$(basename -- "$own")" <<<"$here"; then rm -rf "$own"; fi
done
# Gives a version its own files and every kept one, before it starts (Next.js lists them then).
link_static() {
  local dir=$1/.next/static k
  [ -f "$1/.kept" ] || return
  rm -rf "$dir.new"
  cp -al "$KEPT/$(basename -- "$1")" "$dir.new" || return
  for k in "$KEPT"/*/; do cp -al --update=none "$k." "$dir.new/" || return; done
  rm -rf "$dir" && mv -T "$dir.new" "$dir"
}
# Beside a version's own places, those of the others: a name says what is in the file.
link_places() {
  local k
  [ -d "$1/public/places" ] || return 0
  for k in "$PLACES"/*/; do
    if [ -d "$k" ]; then cp -al --update=none "$k." "$1/public/places/" || return; fi
  done
}
with_kept_files() { link_static "$1" && link_places "$1" || echo "Couldn't link the files of other versions into $(basename -- "$1"); going on without them."; }

with_kept_files "$rel"
ln -sfn "$rel" "$APP/current.new" && mv -Tf "$APP/current.new" "$APP/current"
systemctl restart stormcentral-app
healthy() {
  for _ in $(seq 45); do
    curl -sf -m 5 "http://127.0.0.1:$PORT/api/health" | grep -q '"ok":true' && return 0
    sleep 2
  done
  return 1
}
if ! healthy; then
  echo "$sha didn't come up; rolling back. The app's last words:"
  journalctl -u stormcentral-app -n 40 --no-pager 2>/dev/null || true
  write "$APP/failed" "$sha again" # it did build: no second try
  if [ -n "$prev" ] && [ -f "$prev/.built" ]; then
    with_kept_files "$prev"
    ln -sfn "$prev" "$APP/current.new" && mv -Tf "$APP/current.new" "$APP/current"
    systemctl restart stormcentral-app
  fi
  exit 1
fi
write "$APP/deployed" "$sha"
rm -f "$APP/failed"
echo "Now running $sha."
# Only now, with the app up and the version before it gone, and only where setup.sh installed it: our own radar map
# (mosaic/) is packed into one file and goes over to the new version too. It picks up where it was. It runs from a copy of
# its own, so that a version where it doesn't build, or one that goes later, doesn't stop it.
if systemctl is-enabled -q stormcentral-mosaic 2>/dev/null; then
  if [ ! -f "$rel/.mosaic.mjs" ] && ! (cd "$rel" && nice -n 10 runuser -u "$SVC_USER" -- npx esbuild mosaic/main.ts --bundle --platform=node --format=esm --target=node22 --outfile=.mosaic.mjs --log-level=warning); then
    rm -f "$rel/.mosaic.mjs"
    echo "Couldn't build our own radar map of $sha; the one that runs stays."
  elif cp "$rel/.mosaic.mjs" "$APP/mosaic.mjs.new" && mv -f "$APP/mosaic.mjs.new" "$APP/mosaic.mjs"; then
    # (Asked again: somebody may have switched it off while it was packed.)
    if systemctl is-enabled -q stormcentral-mosaic 2>/dev/null; then
      systemctl restart stormcentral-mosaic || echo "Our own radar map didn't restart (journalctl -u stormcentral-mosaic)."
    fi
  else
    echo "Couldn't put our own radar map of $sha in place; the one that runs stays."
  fi
fi

# Keep the newest three releases that finished building (the running one is always among them), so failed builds
# never push out one to roll back to; whatever is left of a build that didn't finish goes.
cur=$(readlink -f "$APP/current")
for old in "$APP"/releases/*/; do
  old=${old%/}
  if [ ! -f "$old/.built" ] && [ "$old" != "$cur" ]; then rm -rf "$old"; fi
done
built | tail -n +4 | while read -r old; do
  if [ "$old" != "$cur" ]; then rm -rf "$old"; fi
done
# The others get the new version's files too, for going back to one of them by hand.
for r in "$APP"/releases/*/; do
  r=${r%/}
  if [ "$r" != "$cur" ]; then with_kept_files "$r"; fi
done

# The chance of rain in the next hour (research/next-hour/), only where setup.sh installed it. A folder for each content,
# with its own Python packages (fixed to their checksums), and a link that moves once a new one is complete and starts.
# With the same content as before, and a Python that still works, there's nothing to do. Last of all, and nothing of it
# ends this script: it's an experiment, and takes twice its 440 MB while one follows the other.
if systemctl is-enabled -q stormcentral-next-hour.timer 2>/dev/null; then
  from=$rel/research/next-hour own=$APP/next-hour
  parts=(country.py mrms.py chosen.json within.json requirements.txt weights/net_a.onnx)
  works() { runuser -u "$SVC_USER" -- "$1/venv/bin/python" -c 'import cv2, numpy, onnxruntime, scipy.spatial' 2>/dev/null; }
  stays() { if [ -f "$own/current/country.py" ]; then echo "the one that was there stays."; else echo "it isn't installed."; fi; }
  copy() {
    local f
    mkdir -p "$1/weights" || return
    for f in "${parts[@]}"; do cp "$from/$f" "$1/$f" || return; done
  }
  if ! id=$(cd "$from" 2>/dev/null && cat "${parts[@]}" 2>/dev/null | sha256sum | cut -c1-16); then
    echo "This version has no chance of rain in the next hour; $(stays)"
  elif [ "$(readlink "$own/current" 2>/dev/null)" != "$id" ] || ! works "$own/current"; then
    to=$own/$id
    rm -rf "$to"
    if ! room 1000; then
      echo "Less than 1 GB of disk is free, too little for the chance of rain in the next hour; $(stays)"
    elif copy "$to" \
      && nice -n 10 runuser -u "$SVC_USER" -- python3 -m venv "$to/venv" \
      && nice -n 10 runuser -u "$SVC_USER" -- "$to/venv/bin/pip" install -q --no-cache-dir --no-deps --require-hashes --only-binary :all: -r "$to/requirements.txt" \
      && works "$to" && ln -sfn "$id" "$own/current.new" && mv -Tf "$own/current.new" "$own/current"; then
      find "$own" -mindepth 1 -maxdepth 1 -type d ! -name "$id" -exec rm -rf {} + || true
      # (Somebody may have switched it off meanwhile.)
      if systemctl is-enabled -q stormcentral-next-hour.timer; then systemctl start --no-block stormcentral-next-hour.service || true; fi
    else
      rm -rf "$to" "$own/current.new" || true
      echo "Couldn't install the chance of rain in the next hour of $sha; $(stays)"
    fi
  fi
fi
