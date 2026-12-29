#!/usr/bin/env bash
# Sets up a self-hosted Storm Central on one or more Ubuntu 24.04 servers. It
# asks which parts this server gets; an empty answer skips that part:
#   • the Pro data server (MESH, rotation tracks, VIL, GOES RGBs for Professional mode), behind HTTPS
#   • the web app itself, behind Cloudflare, updating itself from main (app-deploy.sh)
#   • with it, our own radar map of the whole country (mosaic/)
#   • with it, the chance of rain in the next hour, an experiment (research/next-hour/)
#   • with the web app, our own US forecast (forecast-server/), while app.env has NEXT_PUBLIC_OWN_FORECAST_FOR
#   • the failover watcher: on another server, points the app's address at a backup copy if the app server stops
#     answering (failover.sh)
#
# It installs the packages those parts need, opens the firewall for SSH and web traffic only, puts the code and
# builds in /opt/stormcentral and the answers and settings in /etc/stormcentral (readable by root and the service
# only), and runs each part as a systemd service or a Docker container. Settings changed by hand in app.env are kept.
# Ubuntu's own security updates install themselves from then on; Node and Caddy are updated by each run of this.
#
# Install, or run it again to update (the answers are kept; Enter keeps each one):
#   curl -fsSL https://raw.githubusercontent.com/KingCreeper531/StormCentral/main/vps/setup.sh | sudo bash
set -euo pipefail

# Everything is in main(), so bash has read the whole script before running any
# of it: with `curl … | bash`, a command reading stdin would otherwise eat the rest.
main() {

REPO=https://github.com/KingCreeper531/StormCentral.git
BRANCH=${STORMCENTRAL_BRANCH:-main}
BASE=/opt/stormcentral
# What root runs lies here, never under $BASE: that belongs to the web app's user, and whoever got into the app could put
# something else in its place, or a program beside it where Node and npm look for one (they search all the folders above).
SRC=/usr/local/lib/stormcentral-code
# Where it was until December 2026.
OLD_SRC=$BASE/StormCentral
CONF=/etc/stormcentral
SETTINGS=$CONF/setup.env
SVC_USER=stormcentral
# With the web app on the same server, the Pro data server's own Caddy moves here (local only) and the app's Caddy
# passes its address through.
PRO_LOCAL_PORT=8081

STEP="" CHANGED=""
say() { STEP=$*; printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!!  %s\033[0m\n' "$*"; }
[ "$(id -u)" = 0 ] || { echo "Run it as root: curl -fsSL … | sudo bash"; exit 1; }
. /etc/os-release
[ "${ID:-}" = ubuntu ] || warn "Made for Ubuntu 24.04; this is ${PRETTY_NAME:-unknown}. Carrying on."

# Whether Ubuntu waits for a restart of the server: it says so itself, or a newer kernel is there than the one running.
restart_needed() {
  local boot=${BOOT:-/boot} running newest
  running=$(uname -r)
  newest=$(cd "$boot" 2>/dev/null && ls vmlinuz-* 2>/dev/null | sort -V | tail -n 1) || newest=""
  if [ -e "${RUN:-/run}/reboot-required" ] || { [ -e "$boot/vmlinuz-$running" ] && [ "$newest" != "vmlinuz-$running" ]; }; then
    warn "This server needs a restart to finish Ubuntu's updates: sudo reboot. Everything here comes back by itself, within a few minutes."
  else
    echo "This server doesn't need a restart."
  fi
}

# However it stops halfway (a download that fails, say, without a word of its own), the last line tells what to do.
stopped() {
  local code=$?
  if [ "$code" = 0 ] || [ -z "$STEP" ]; then return; fi
  printf '\n\033[1;31mIt stopped before it was through, at: %s\033[0m\n' "$STEP" >&2
  if [ -z "$CHANGED" ]; then echo "The parts that ran here before go on as they were. Run the same command again." >&2; else echo "Run the same command again to finish it." >&2; fi
}
trap stopped EXIT

# ── The answers ─────────────────────────────────────────────────────────────
mkdir -p "$CONF"
chmod 755 "$CONF"
DOMAIN="" APP_DOMAIN="" OWN_RADAR="no" NEXT_HOUR="no" WATCHER_IP="" WATCH_DOMAIN="" WATCH_IP="" CF_API_TOKEN="" NTFY_TOPIC="" BACKUP_HOST="storm-central-pi.vercel.app"
# shellcheck disable=SC1090
[ -f "$SETTINGS" ] && . "$SETTINGS"

ask() { # ask VAR "Question" [secret]
  local var=$1 q=$2 secret=${3:-} cur ans=""
  cur=${!var}
  # No terminal (piped without one, or automation): keep the saved answers.
  { : </dev/tty; } 2>/dev/null || return 0
  if [ -n "$secret" ]; then
    read -r -s -p "$q${cur:+ [Enter keeps the current one]}: " ans </dev/tty
    echo >/dev/tty
  else
    read -r -p "$q${cur:+ [$cur]}: " ans </dev/tty
  fi
  [ -n "$ans" ] && printf -v "$var" '%s' "$ans"
  return 0
}

is_ipv4() {
  local n
  [[ $1 =~ ^([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})\.([0-9]{1,3})$ ]] || return 1
  for n in "${BASH_REMATCH[@]:1}"; do [ "$((10#$n))" -le 255 ] || return 1; done
}
# One address or several, IPv4 or IPv6, or ranges of them ("2001:db8::/64"): the firewall and Caddy take those too.
is_ips() {
  local ip
  for ip in $1; do
    [[ $ip != */* || $ip =~ /[0-9]{1,3}$ ]] || return 1
    ip=${ip%/*}
    is_ipv4 "$ip" || [[ $ip =~ ^[0-9A-Fa-f:]*:[0-9A-Fa-f:]*:[0-9A-Fa-f:.]*$ ]] || return 1
  done
}
is_host() { [[ $1 =~ ^([A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?\.)+[A-Za-z0-9-]*[A-Za-z][A-Za-z0-9-]*$ ]]; }
# Asks until the answer is one, or empty; "needed": until there is one. (Caddy doesn't start with a mistyped address, and then nobody gets to the app.)
ask_for() { # ask_for ipv4|ips|host VAR "Question" [needed]
  local kind=$1 var=$2 needed=${4:-} saved=${!2} what
  case $kind in host) what="a domain like app.example.com" ;; *) what="an IP address like 203.0.113.9" ;; esac
  while :; do
    ask "$var" "$3"
    # Without the spaces around it, and a domain without https:// and what comes after it.
    read -r "${var?}" <<<"${!var}" || true
    # Enter keeps what was saved: this takes it away.
    if [ "${!var,,}" = none ]; then printf -v "$var" ''; fi
    if [ "$kind" = host ]; then printf -v "$var" '%s' "$(sed -E 's#^https?://##; s#/.*$##' <<<"${!var}")"; fi
    if [ -n "${!var}" ]; then
      if "is_$kind" "${!var}"; then return 0; fi
      echo "\"${!var}\" isn't $what.$([ -n "$needed" ] || echo " For no answer, type none.") (The question was: $3)" >&2
    else
      [ -n "$needed" ] || return 0
      echo "This needs an answer: $what. (The question was: $3)" >&2
      # The saved one is offered again.
      printf -v "$var" '%s' "$saved"
    fi
    { : </dev/tty; } 2>/dev/null || { echo "Put it right in $SETTINGS, or run this from a terminal." >&2; exit 1; }
  done
}

echo "Storm Central server setup. Leave an answer empty to skip that part; \"none\" takes a saved one away."
ask_for host DOMAIN "Pro data server on this server? Its domain (e.g. pro.example.com; DNS A record pointing here, not proxied)"
ask_for host APP_DOMAIN "Web app on this server? Its domain (e.g. app.example.com, on Cloudflare)"
if [ -n "$APP_DOMAIN" ]; then
  ask_for ips WATCHER_IP "IP of the server that will watch this one for failover (it's let through the firewall; empty if you have no watcher)"
  # Leave it out only without a watcher: a watcher that's turned away sees the app as down and moves the address to
  # the backup for good. Without one, the app's Cloudflare DNS record has to be pointed at this server by hand.
  [ -n "$WATCHER_IP" ] || warn "No watcher: nothing moves the app's address to a backup if this server goes down."
  ask OWN_RADAR "Our own radar map on this server (about half a processor core and up to all of one, up to 600 MB of memory, 500 MB of disk, 20 to 30 GB of downloads a day)? yes/no"
  ask NEXT_HOUR "The chance of rain in the next hour, an experiment, on this server (one processor core for about 20 seconds every 10 minutes, up to 700 MB of memory while it runs, 1 GB of disk, 0.2 to 0.5 GB of downloads a day)? yes/no"
fi
case "${OWN_RADAR,,}" in y | yes) OWN_RADAR=yes ;; *) OWN_RADAR=no ;; esac
case "${NEXT_HOUR,,}" in y | yes) NEXT_HOUR=yes ;; *) NEXT_HOUR=no ;; esac
ask_for host WATCH_DOMAIN "Failover watcher on this server? The web app's domain it watches (on another server)"
if [ -n "$WATCH_DOMAIN" ]; then
  # Without these two it would find the app down for good, or have nothing to switch to.
  ask_for ipv4 WATCH_IP "That app server's public IP" needed
  ask CF_API_TOKEN "Cloudflare API token (Zone: DNS Edit, Cache Rules Edit, Zone Settings Edit)" secret
  ask_for host BACKUP_HOST "Host name of the backup copy of the app" needed
  ask NTFY_TOPIC "ntfy topic for a notification on every switch and on trouble with the app server (optional; pick something hard to guess)"
fi
if [ -n "$APP_DOMAIN" ] && [ -n "$WATCH_DOMAIN" ]; then
  echo "The watcher has to run on a different server from the app it watches." >&2
  exit 1
fi

# ── The old live stream ─────────────────────────────────────────────────────
# Storm Central once had a live stream of its own. On a server that ran it, its services, keys and files go, before the
# answers are saved without it. Anywhere else there's nothing to do, and nothing of the other parts is touched.
STREAM_REMOVED=""
remove_old_stream() {
  local units=/etc/systemd/system u f ollama_set=""
  for u in stormcentral-stream-restart.timer stormcentral-stream-restart.service stormcentral-stream-vertical.service stormcentral-stream.service; do
    [ -e "$units/$u" ] || continue
    systemctl disable --now "$u" >/dev/null 2>&1 || warn "Couldn't stop $u; a restart of this server does."
    rm -rf "$units/$u" "$units/$u.d"
    systemctl reset-failed "$u" >/dev/null 2>&1 || true
    STREAM_REMOVED=yes
  done
  for f in "$CONF"/stream{,-vertical}.env{,.new} "$BASE"/{stream,browsers,stream-state.json,stream-vertical-state.json}; do
    if [ -e "$f" ]; then rm -rf "$f"; STREAM_REMOVED=yes; fi
  done
  # The web app runs as the same user, so only the names the stream and its Chromium used.
  find /tmp -maxdepth 1 -user "$SVC_USER" \( -name 'scl-chromium-*' -o -name 'scl-chat-*' -o -name '*org.chromium.*' \
    -o -name 'playwright-artifacts-*' -o -name stormcentral-chromium -o -name stormcentral-chromium-vertical -o -name stormcentral-segments \
    -o -name stormcentral-segments-vertical -o -name stormcentral-xdg -o -name stormcentral-stream \) -exec rm -rf {} + 2>/dev/null || true
  # Ollama worded what the stream said. Our settings for it go; Ollama itself and its models are never deleted.
  if [ -e "$units/ollama.service.d/stormcentral.conf" ]; then
    rm -f "$units/ollama.service.d/stormcentral.conf"
    rmdir "$units/ollama.service.d" 2>/dev/null || true
    ollama_set=yes STREAM_REMOVED=yes
  fi
  if [ -n "$STREAM_REMOVED" ]; then
    systemctl daemon-reload || true
    say "The live stream is gone from this server: Storm Central doesn't have one any more"
    echo "Programs it used stay, in case something else needs them: ffmpeg, xvfb, pulseaudio, pipx and edge-tts."
  fi
  # AI=yes among the saved answers: it was installed for the stream.
  if grep -qsx 'AI=yes' "$SETTINGS" && systemctl cat ollama.service >/dev/null 2>&1; then
    if systemctl disable --now ollama.service >/dev/null 2>&1; then
      echo "Ollama, the stream's local AI, is turned off and can be uninstalled (if you use it yourself: sudo systemctl enable --now ollama)."
    else
      warn "Couldn't turn off Ollama, the stream's local AI. To try again: sudo systemctl disable --now ollama"
    fi
  elif [ -n "$ollama_set" ] && systemctl cat ollama.service >/dev/null 2>&1; then
    echo "Ollama, once set up for the stream, stays as it is. If nothing else uses it, it can be uninstalled."
  fi
}
remove_old_stream

umask 077
for v in DOMAIN APP_DOMAIN OWN_RADAR NEXT_HOUR WATCHER_IP WATCH_DOMAIN WATCH_IP CF_API_TOKEN BACKUP_HOST NTFY_TOPIC; do printf '%s=%q\n' "$v" "${!v}"; done >"$SETTINGS"
umask 022

if [ -z "$DOMAIN$APP_DOMAIN$WATCH_DOMAIN" ]; then
  echo
  if [ -n "$STREAM_REMOVED" ]; then
    echo "The live stream was this server's only part, so there's nothing left for it to run. To give it another part, run the same command again."
  else
    echo "No part picked, so nothing was installed. To pick one, run the same command again."
  fi
  return 0
fi

# The web app's settings (.env.example lists them): the same values as the backup copy's.
APP_ENV=$CONF/app.env

# A pasted value without the quotes and spaces around it.
bare() {
  local v=$1 was="" q
  while [ "$v" != "$was" ]; do
    was=$v
    for q in '[[:space:]]' \" \' \` “ ” ‘ ’; do
      v=${v#$q}
      v=${v%$q}
    done
  done
  printf '%s' "$v"
}
# A setting's value in a settings file, as the app's service hands it over: the last one if it's there twice, without
# the spaces around it and one pair of plain quotes. Anything else stays, because the app gets it too.
setting() {
  local v
  v=$(sed -n "s/^$1=//p" "$2" | tail -n 1 | sed 's/^[[:space:]]*//; s/[[:space:]]*$//')
  case $v in \"*\" | \'*\') v=${v:1:-1} ;; esac
  printf '%s' "$v"
}
# What's wrong with a settings file's database address or token, without ever showing either; nothing if both look
# right. The app itself starts without a database, so a bad one would only show when somebody signs in.
database_problem() { # database_problem FILE
  local url token dots
  url=$(setting DATABASE_URL "$1")
  token=$(setting DATABASE_AUTH_TOKEN "$1")
  [ -n "$token" ] || token=$(setting TURSO_AUTH_TOKEN "$1")
  dots=${token//[^.]/}
  if [[ $url == file:?* ]]; then
    : # A local file needs no token.
  elif ! [[ $url =~ ^(libsql|https)://[A-Za-z0-9.-]+(:[0-9]+)?/?$ ]]; then
    echo "DATABASE_URL isn't an address starting with libsql:// or https:// and nothing else (or file: and a path, for a local file)."
  elif [ -z "$token" ]; then
    echo "There's no DATABASE_AUTH_TOKEN, and only a local file: database works without one."
  elif [[ $token == *=* ]]; then
    echo "DATABASE_AUTH_TOKEN has a name in front of the token. Only the token itself goes after the equals sign."
  elif [[ $token == eyJ* ]] && [ "${#dots}" -gt 2 ]; then
    echo "DATABASE_AUTH_TOKEN is more than one token run together."
  elif ! [[ $token =~ ^eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$ ]]; then
    echo "DATABASE_AUTH_TOKEN isn't a database token. One starts with eyJ and has three parts with dots between them, and nothing else, like a stray quote or a space."
  fi
}

if [ -n "$APP_DOMAIN" ]; then
  if [ ! -s "$APP_ENV" ] || ! grep -q '^DATABASE_URL=' "$APP_ENV"; then
    { : </dev/tty; } 2>/dev/null || { echo "The web app needs its settings ($APP_ENV); run this from a terminal." >&2; exit 1; }
    echo
    echo "Paste the web app's environment variables (.env.example lists them), one KEY=value per line."
    echo "At least DATABASE_URL and DATABASE_AUTH_TOKEN (the same Turso database as the backup copy's, so both share everything)."
    echo "Finish with an empty line:"
    (umask 077 && : >"$APP_ENV.new")
    while IFS= read -r line </dev/tty; do
      [ -z "$line" ] && break
      # Vercel's Turso integration names them TURSO_DATABASE_URL / TURSO_AUTH_TOKEN; the app reads either.
      if [[ $line =~ ^[[:space:]]*(TURSO_)?DATABASE_URL[[:space:]]*=(.*)$ ]]; then
        line="DATABASE_URL=$(bare "${BASH_REMATCH[2]}")"
      elif [[ $line =~ ^[[:space:]]*(TURSO|DATABASE)_AUTH_TOKEN[[:space:]]*=(.*)$ ]]; then
        line="DATABASE_AUTH_TOKEN=$(bare "${BASH_REMATCH[2]}")"
      fi
      [[ "$line" =~ ^[A-Za-z_][A-Za-z0-9_]*= ]] && printf '%s\n' "$line" >>"$APP_ENV.new"
    done
    grep -q '^DATABASE_URL=' "$APP_ENV.new" || { rm -f "$APP_ENV.new"; echo "No DATABASE_URL (or TURSO_DATABASE_URL); nothing changed." >&2; exit 1; }
    problem=$(database_problem "$APP_ENV.new")
    [ -z "$problem" ] || { rm -f "$APP_ENV.new"; echo "$problem Nothing changed: run this again and paste the settings with the right one." >&2; exit 1; }
    grep -q '^NWS_USER_AGENT=' "$APP_ENV.new" || echo 'NWS_USER_AGENT="StormCentral (github.com/KingCreeper531/StormCentral)"' >>"$APP_ENV.new"
    mv "$APP_ENV.new" "$APP_ENV"
  else
    problem=$(database_problem "$APP_ENV")
    [ -z "$problem" ] || warn "In $APP_ENV: $problem Sign-in, spotter posts and profiles won't work until it's put right."
  fi
  grep -qE '^DATABASE_URL="?(libsql|https)://' "$APP_ENV" || warn "DATABASE_URL isn't a Turso (libsql://) address: a backup copy and this server would keep separate data."
  # Lines are added below: not onto the end of the last one, when it was saved without a line break.
  [ -z "$(tail -c 1 "$APP_ENV")" ] || echo >>"$APP_ENV"
  # Links in emails (password reset) always point here, whatever headers a request carries.
  grep -q '^PUBLIC_SITE_URL=' "$APP_ENV" || echo "PUBLIC_SITE_URL=https://$APP_DOMAIN" >>"$APP_ENV"
  # Signing in with Google: only where somebody wants it. Enter leaves it as it is, "none" switches it off.
  google_keys() {
    local google_id="" google_secret="" was
    { : </dev/tty; } 2>/dev/null || return 0
    was=$(setting GOOGLE_CLIENT_ID "$APP_ENV")
    if [ -n "$was" ]; then ask google_id 'Sign in with Google is on. A new client ID (Enter keeps it, "none" switches it off)'; else ask google_id "Sign in with Google? Its client ID (Enter: off)"; fi
    google_id=$(bare "$google_id")
    [ -n "$google_id" ] || return 0
    if [ "${google_id,,}" != none ]; then
      [[ $google_id == *.apps.googleusercontent.com ]] || { warn "That isn't a Google client ID (they end in .apps.googleusercontent.com). Nothing changed."; return 0; }
      ask google_secret "Its client secret" secret
      google_secret=$(bare "$google_secret")
      [[ $google_secret =~ ^[A-Za-z0-9_-]+$ ]] || { warn "Without its secret Google's client ID is no use. Nothing changed."; return 0; }
    fi
    sed -i '/^GOOGLE_CLIENT_\(ID\|SECRET\)=/d' "$APP_ENV"
    [ "${google_id,,}" = none ] || printf 'GOOGLE_CLIENT_ID=%s\nGOOGLE_CLIENT_SECRET=%s\n' "$google_id" "$google_secret" >>"$APP_ENV"
  }
  google_keys
  # The Pro data server on this server: Professional mode's products and the radar's lightning bolts (GOES flashes).
  [ -n "$DOMAIN" ] && ! grep -q '^NEXT_PUBLIC_PRO_SERVER=' "$APP_ENV" && echo "NEXT_PUBLIC_PRO_SERVER=https://$DOMAIN" >>"$APP_ENV"
fi

# ── Packages ────────────────────────────────────────────────────────────────
say "Installing packages"
export DEBIAN_FRONTEND=noninteractive
# Ubuntu's own updates may be at it: that's waited for.
apt-get() { command apt-get -o DPkg::Lock::Timeout=600 "$@"; }
# (One source that's gone or has a new key isn't to stop everything: what was read from it before still counts.)
apt-get update -qq || warn "Not every source of packages could be read. Going on with what is known from before."
apt-get install -y -qq ca-certificates curl git jq ufw gnupg >/dev/null
# Only what this server's parts need (Docker isn't installed over one that's already there).
if [ -n "$DOMAIN" ] && ! command -v docker >/dev/null; then apt-get install -y -qq docker.io docker-compose-v2 >/dev/null; fi
if [ -n "$APP_DOMAIN" ] && { ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; }; then
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi

if [ -n "$APP_DOMAIN" ] && [ "$NEXT_HOUR" = yes ]; then
  apt-get install -y -qq python3-venv >/dev/null || warn "Couldn't install python3-venv, which the chance of rain in the next hour needs. Everything else goes on."
fi

# Node and Caddy have sources of their own, which Ubuntu's daily updates leave alone. Each run of this brings them up to
# date, never to another main number. Whatever goes wrong with one, it stays as it is and everything else goes on; what
# came of it is told at the end. A new Node counts from the next start of the app, a new Caddy after a moment's restart.
OWN_FINE="" OWN_WARN=()
update_own() { # update_own NAME PACKAGE PROGRAM "Its source's host"
  local program have best="" list was_up="" pid why="" built age=""
  program=$(readlink -f "$(command -v "$3")")
  have=$(dpkg-query -W -f '${Version}' "$2" 2>/dev/null)
  if ! dpkg-query -S "$program" 2>/dev/null | grep -q "^$2[:,]"; then
    OWN_WARN+=("$1 wasn't installed from $4, so this doesn't update it.")
    return
  fi
  list=$(grep -lsF "$4" "${ETC:-/etc}"/apt/sources.list.d/*.list "${ETC:-/etc}"/apt/sources.list.d/*.sources | head -n 1)
  # Its source alone, and any failure counts: a plain update says all is well with the old list.
  if [ -n "$list" ] && apt-get update -qq -o Dir::Etc::sourcelist="$list" -o Dir::Etc::sourceparts=- -o APT::Get::List-Cleanup=0 \
    -o APT::Update::Error-Mode=any -o Acquire::Retries=2 >/dev/null 2>&1; then
    best=$(apt-cache madison "$2" | awk -F ' *[|] *' -v host="$4" -v main="${have%%.*}." 'index($3, host) && / Packages$/ && index($2, main) == 1 { print $2 }' | sort -V | tail -n 1)
  fi
  if [ -z "$best" ]; then
    why="$4 couldn't be asked for a newer one"
  elif dpkg --compare-versions "$best" gt "$have"; then
    if systemctl is-active -q "$2"; then was_up=yes; fi
    # Not under a build that is running (app-deploy.sh has the same lock). Caddy's package brings a Caddyfile: ours stays.
    # And needrestart isn't to restart the app for it: that's done below, with the app's new version.
    # (The lock is only root's: app-deploy.sh says why.)
    (umask 077 && : >>"${RUN:-/run}/stormcentral-app-deploy.lock")
    chmod 600 "${RUN:-/run}/stormcentral-app-deploy.lock"
    if ! (
      if ! flock -n 8; then
        echo "The app is being updated; $1 waits for that (a few minutes, 20 at most)."
        flock -w "${WAIT_SECONDS:-1200}" 8 || exit 1
      fi
      touch "${RUN:-/run}/stormcentral-app-deploy.lock"
      NEEDRESTART_SUSPEND=1 apt-get install -y -qq --only-upgrade -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold "$2=$best" </dev/null >/dev/null
    ) 8>>"${RUN:-/run}/stormcentral-app-deploy.lock"; then
      why="${best%%-*} couldn't be installed"
    fi
    if [ -n "$was_up" ]; then
      # Its package restarts it. If it didn't, the old program is still the one that runs.
      pid=$(systemctl show -p MainPID --value "$2")
      case $(readlink "${PROC:-/proc}/$pid/exe") in *"(deleted)") systemctl restart "$2" ;; esac
      # Nobody gets to the app without it.
      if ! systemctl is-active -q "$2"; then
        why="${best%%-*} doesn't start on this server"
        apt-get install -y -qq --allow-downgrades -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold "$2=$have" </dev/null >/dev/null
        systemctl is-active -q "$2" || systemctl restart "$2"
      fi
    fi
    have=$(dpkg-query -W -f '${Version}' "$2" 2>/dev/null)
  fi
  # The program's date is the day it was built. (Some builds have none: 1970 or 1980.)
  built=$(stat -c %Y "$program" 2>/dev/null) || built=0
  if [ "$built" -gt 1500000000 ] && [ $(($(date +%s) - built)) -gt $((183 * 86400)) ]; then age=$(LC_ALL=C date -u -d "@$built" '+%B %Y'); fi
  if [ -n "$why" ]; then
    OWN_WARN+=("$1 stays at ${have%%-*}${age:+, from $age}: $why. The next run of this tries again.")
  elif [ -n "$age" ]; then
    OWN_WARN+=("$1 ${have%%-*} is from $age, and there is nothing newer with the same main number: the app needs to move to the next one.")
  else
    OWN_FINE+="${OWN_FINE:+, }$1 ${have%%-*}"
  fi
}
own_updates() {
  local w
  [ -z "$OWN_FINE" ] || echo "$OWN_FINE: up to date."
  for w in "${OWN_WARN[@]}"; do warn "$w"; done
}
if [ -n "$APP_DOMAIN" ]; then update_own Node nodejs node deb.nodesource.com || true; fi

# Ubuntu's security updates install themselves once a day, and nothing else does: no other updates, nothing from the
# sources of Node and Caddy, and no restart of the server. Written again each time, so an answer Ubuntu's own dialog left
# behind doesn't count. (The first two are the release as it came out and its security updates; the last two come with Ubuntu Pro.)
UPDATES="" ETC=${ETC:-/etc}
if [ "${ID:-}" = ubuntu ]; then
  say "Ubuntu's security updates, by themselves"
  apt-get install -y -qq unattended-upgrades >/dev/null
  cat >"$ETC/apt/apt.conf.d/90stormcentral" <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
#clear Unattended-Upgrade::Allowed-Origins;
#clear Unattended-Upgrade::Origins-Pattern;
Unattended-Upgrade::Allowed-Origins {
  "${distro_id}:${distro_codename}";
  "${distro_id}:${distro_codename}-security";
  "${distro_id}ESMApps:${distro_codename}-apps-security";
  "${distro_id}ESM:${distro_codename}-infra-security";
};
Unattended-Upgrade::Automatic-Reboot "false";
EOF
  # An update of a library restarts the services that use it (needrestart, which comes with Ubuntu's servers). The app is
  # back within Caddy's 15 seconds. But these run for a moment or for minutes and end by themselves: a restart would only
  # stop a new version of the app halfway through its build.
  mkdir -p "$ETC/needrestart/conf.d"
  echo '$nrconf{override_rc}{qr(^stormcentral-(app-deploy|trouble|failover)\.service$)} = 0;' >"$ETC/needrestart/conf.d/stormcentral.conf"
  # And the updates wait for a build that is under way. (The other way round app-deploy.sh does.)
  mkdir -p "$ETC/systemd/system/apt-daily-upgrade.service.d"
  printf '[Unit]\nAfter=stormcentral-app-deploy.service\n' >"$ETC/systemd/system/apt-daily-upgrade.service.d/stormcentral.conf"
  systemctl daemon-reload
  systemctl unmask apt-daily.timer apt-daily-upgrade.timer apt-daily.service apt-daily-upgrade.service >/dev/null 2>&1 || true
  # Started at the very end: the first round of updates isn't to meet the build below.
  if systemctl enable apt-daily.timer apt-daily-upgrade.timer >/dev/null 2>&1; then UPDATES=yes; else warn "Couldn't switch on Ubuntu's own security updates."; fi
fi

# Room for memory spikes (the app being built while a GOES scan is processed).
if ! swapon --show | grep -q .; then
  say "Adding a 4 GB swap file"
  fallocate -l 4G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >>/etc/fstab
fi

say "Firewall: SSH, HTTP and HTTPS only"
ufw allow OpenSSH >/dev/null
if [ -n "$APP_DOMAIN" ]; then
  # Both lists or none: with half of them, Caddy would turn away everybody who comes through the other half, and the
  # watcher, which is let in, wouldn't notice. When one can't be had, those of the last time do: they hardly ever change.
  CF_LIST=$CONF/cloudflare-ips
  cf_ranges() { curl -fsS -m 20 --retry 3 "https://www.cloudflare.com/ips-$1" | grep -E '^[0-9a-f:.]+/[0-9]+$'; }
  if v4=$(cf_ranges v4) && v6=$(cf_ranges v6); then
    CF_RANGES="$v4 $v6"
    printf '%s\n' $CF_RANGES >"$CF_LIST"
  else
    CF_RANGES=""
    for old in "$(cat "$CF_LIST" 2>/dev/null || true)" "$(sed -n 's/^[[:space:]]*trusted_proxies static //p' /etc/caddy/Caddyfile 2>/dev/null || true)"; do
      if [[ $old =~ [0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/[0-9] && $old =~ [0-9a-f]:[0-9a-f:]*/[0-9] ]]; then CF_RANGES=$old; break; fi
    done
    [ -n "$CF_RANGES" ] || { echo "Cloudflare's list of its addresses couldn't be loaded, and there's none from before." >&2; exit 1; }
    warn "Cloudflare's list of its addresses couldn't be loaded, so the one from the last time stays."
  fi
fi
if [ -n "$APP_DOMAIN" ] && [ -z "$DOMAIN" ]; then
  # The web app only answers Cloudflare (and the watcher), so nobody can get around Cloudflare's cache and protection.
  # With the Pro data server here too, 80/443 stay open to everyone (its address isn't behind Cloudflare), and Caddy
  # turns away anyone else who asks for the app instead (below).
  ufw delete allow 80/tcp >/dev/null 2>&1 || true
  ufw delete allow 443/tcp >/dev/null 2>&1 || true
  for r in $CF_RANGES ${WATCHER_IP:+$WATCHER_IP}; do
    ufw allow proto tcp from "$r" to any port 80,443 >/dev/null
  done
else
  ufw allow 80/tcp >/dev/null
  ufw allow 443/tcp >/dev/null
  ufw allow 443/udp >/dev/null
fi
ufw --force enable >/dev/null

# ── The code ────────────────────────────────────────────────────────────────
id "$SVC_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "$BASE" --shell /usr/sbin/nologin "$SVC_USER"
chmod 755 "$BASE"
say "Getting Storm Central ($BRANCH)"
if [ -d "$SRC/.git" ]; then
  git -C "$SRC" fetch -q --depth 1 origin "$BRANCH"
  git -C "$SRC" reset -q --hard FETCH_HEAD
else
  git clone -q --depth 1 -b "$BRANCH" "$REPO" "$SRC"
fi

# ── Pro data server ─────────────────────────────────────────────────────────
if [ -n "$DOMAIN" ]; then
  say "Pro data server for https://$DOMAIN"
  here=$(hostname -I | tr ' ' '\n' | grep -v ':' | head -1)
  there=$(getent ahostsv4 "$DOMAIN" | awk 'NR==1{print $1}' || true)
  [ -n "$there" ] && [ "$there" != "$here" ] && warn "$DOMAIN points to $there, but this server is $here. HTTPS won't work until the DNS A record points here."
  [ -z "$there" ] && warn "$DOMAIN doesn't resolve yet. Add an A record for it pointing to $here; HTTPS starts working once it does."
  # What was added there by hand (.env.example has more settings) stays.
  tuning=$(grep -vE '^(DOMAIN|PRO_HTTP|PRO_HTTPS)=' "$SRC/pro-server/.env" 2>/dev/null) || tuning=""
  # From the old place only root's own file, no link, and only what the settings are for: the app's user can write there.
  # It's opened once, and what was opened is looked at and read, whatever lies in its place by then.
  before=$OLD_SRC/pro-server/.env left=""
  if [ -e "$before" ]; then
    names=$(grep -oE '\$\{[A-Z_]+' "$SRC/pro-server/docker-compose.yml" | tr -d '${' | grep -vE '^(DOMAIN|PRO_HTTP|PRO_HTTPS)$' | sort -u | paste -sd '|')
    # shellcheck disable=SC2016 # expanded by the inner bash
    if old=$(timeout 5 bash -c '[ -f "$1" ] && [ ! -L "$1" ] && exec <"$1" && [ "$(stat -Lc "%u %F" /dev/stdin)" = "0 regular file" ] && cat' bash "$before" 2>/dev/null); then
      # Without the remarks behind them (.env.example has some), and of a setting that stands there twice the last, as Docker
      # takes it.
      old=$(sed -E 's/[[:space:]]+#.*//' <<<"$old" | tac | awk -F= '!/^[[:space:]]*(#|$)/ { k = $1; gsub(/[^A-Za-z0-9_]/, "", k); if (!seen[k]++) print }' | tac)
      # A value is one word: with anything more, Docker might not take the file at all.
      [ -e "$SRC/pro-server/.env" ] || tuning=$(grep -E "^($names)=[A-Za-z0-9_.,:-]*[[:space:]]*$" <<<"$old") || tuning=""
      left=$(grep -vE '^[[:space:]]*(#|$)|^(DOMAIN|PRO_HTTP|PRO_HTTPS)=' <<<"$old" | cut -d= -f1 | tr -cd 'A-Za-z0-9_\n' | grep -vxF -- "$(cut -d= -f1 <<<"$tuning")" | paste -sd ' ') || left=""
    else
      left="all of it"
    fi
    [ -z "$left" ] || warn "Of the Pro data server's settings in $before, this wasn't taken along: $left. What you still need of it goes into $SRC/pro-server/.env; then delete that file."
  fi
  if [ -n "$APP_DOMAIN" ]; then
    # The web app's Caddy (below) holds ports 80/443 and passes $DOMAIN through to the Pro server's own Caddy, which
    # then serves plain HTTP on a local port only.
    printf 'DOMAIN=\nPRO_HTTP=127.0.0.1:%s\nPRO_HTTPS=127.0.0.1:%s\n' "$PRO_LOCAL_PORT" "$((PRO_LOCAL_PORT + 1))" >"$SRC/pro-server/.env"
  else
    printf 'DOMAIN=%s\n' "$DOMAIN" >"$SRC/pro-server/.env"
  fi
  [ -z "$tuning" ] || printf '%s\n' "$tuning" >>"$SRC/pro-server/.env"
  systemctl enable --now docker >/dev/null
  (cd "$SRC/pro-server" && docker compose -f docker-compose.yml up -d --build --remove-orphans)
else
  warn "No domain: skipping the Pro data server."
fi
# (A Pro data server that isn't asked for any more may still run, with a file from there.)
if { [ -n "$DOMAIN" ] && [ -z "$left" ]; } || [ ! -e "$OLD_SRC/pro-server/.env" ]; then
  rm -rf "$OLD_SRC" || warn "Couldn't delete all of $OLD_SRC. Nothing uses it any more."
fi

# ── Web app ─────────────────────────────────────────────────────────────────
if [ -n "$APP_DOMAIN" ]; then
  say "Web app for https://$APP_DOMAIN"
  if ! command -v caddy >/dev/null || ! caddy version | grep -qE '^v2\.([7-9]|[1-9][0-9])'; then
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/gpg.key | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
    curl -1sLf https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt >/etc/apt/sources.list.d/caddy-stable.list
    apt-get update -qq || true
    apt-get install -y -qq caddy >/dev/null
  fi
  # Before its settings: it's the new one that has to take them.
  update_own Caddy caddy caddy dl.cloudsmith.io || true
  chown root:"$SVC_USER" "$APP_ENV"
  chmod 640 "$APP_ENV"
  # Behind Cloudflare: the visitor's IP comes from CF-Connecting-IP, trusted only from Cloudflare's own ranges, and
  # replaces whatever X-Forwarded-For a visitor sent (the app's rate limits read it). Caddy's own certificate is
  # enough: Cloudflare encrypts to it ("Full" SSL mode) and visitors only ever see Cloudflare's.
  CADDYFILE=/etc/caddy/Caddyfile
  cat >"$CADDYFILE.new" <<EOF
{
	# Caddy's own certificate is only for Cloudflare, so it isn't added to this server's trust store.
	skip_install_trust
	servers {
		trusted_proxies static $(echo $CF_RANGES)
		client_ip_headers CF-Connecting-IP
	}
}

(app) {
	# While the app restarts (an update, a crash) visitors wait a second or two instead of getting an error.
	# (Not longer or more often: thousands may be waiting, and each one's tries cost memory and processor time.)
	lb_try_duration 15s
	lb_try_interval 1s
	# By default a GET cut off halfway is sent again each time the app is back: one that crashes it would do so for as long
	# as Caddy tries. With this it mostly goes out once more, and what never got to the app still waits for it. (At busy
	# times it can go out once after each restart until the 15 seconds are over: on a connection somebody else has just
	# used, being cut off counts as never sent. Not lb_retries: that counts the seconds of waiting as well, and visitors
	# would get an error in every restart.)
	lb_retry_match {
		method HEAD
	}
	# Connections to the app are kept for the next visitor, and the next one waits here when all are in use. By default
	# only 32 are kept, and in a rush more new ones came than the app can have waiting (511): thousands were dropped,
	# and those visitors waited seconds for nothing.
	transport http {
		keepalive_idle_conns_per_host {args[0]}
		max_conns_per_host {args[0]}
	}
	header_up X-Forwarded-For {client_ip}
	header_up X-Real-IP {client_ip}
	header_up X-Forwarded-Host {host}
}

https://$APP_DOMAIN {
	tls internal
	# Only through Cloudflare (and the watcher, and checks on this server). The firewall does the same when nothing
	# else here needs ports 80/443; with the Pro data server here they're open to everyone, so this is the one guard.
	@direct not remote_ip $(echo $CF_RANGES) ${WATCHER_IP:+$WATCHER_IP} 127.0.0.1/8 ::1
	abort @direct
	encode zstd gzip
	# What is wrong with this server itself (vps/trouble.sh): for the watcher and this server only. Everybody else gets the
	# app's "not found".
	@trouble {
		path /trouble
		remote_ip 127.0.0.1/8 ::1 ${WATCHER_IP:-}
	}
	handle @trouble {
		root * /var/lib/stormcentral/trouble
		rewrite * /status
		file_server
	}
	# Connections in lanes, so that what waits for somebody else's server never holds up what doesn't. When the weather
	# service hangs, each place's question to it keeps its connection for seconds, and a lane is soon full of them.
	# (Tested with real Caddy: scripts/caddy-lanes.test.ts.)
	# 1. The pages, their files and the health check: the app has the answer. Not the two kinds that ask the database.
	@pages {
		not path /api/* /u/* /moderation /moderation/*
	}
	@health path /api/health
	# 2. The national warnings, alone, asked for just as the app does: with anything more (an id, a time) it's another
	# question, which may wait for the weather service.
	@national {
		path /api/alerts
		expression "{http.request.uri.query} == \"scope=national\""
	}
	# 3. The hazard map, and 4. the storm cells and their arrival times: one question to each source for everybody.
	@map path /api/hazards
	@storms path /api/storm-cells /api/storm-eta
	# 5. What checks a password: two at a time in the app, the rest in a line (src/lib/auth/password.ts), so a flood of wrong
	# ones holds up only this. More than that line is long (MAX_WAITING).
	@signin {
		method POST DELETE
		path /api/auth/login /api/auth/register /api/auth/reset /api/auth/password /api/auth/google /api/auth/google/join /api/auth/code/keep /api/auth/passkey/own /api/auth/logout/others /api/account
	}
	# 6. What asks our database.
	@own path /api/push/* /api/auth/* /api/account /api/account/* /api/posts /api/posts/* /api/comments/* /api/settings /api/activity /api/flags /api/blocks /api/moderation /api/moderation/* /api/community/* /api/chasers /api/spotter-warnings /api/spotter-warnings/* /api/media/* /u/* /moderation /moderation/*
	# 7. A place's own warnings: each is a question to the weather service, so they can't be with the national ones. Those
	# whom it refuses ask here, all for a spot of their own. A few more than questions it gets at a time (PLACE_SLOTS).
	@place {
		path /api/alerts
		query lat=*
	}
	# 8. The place search and the names of positions: the app answers them from its own list. Who doesn't get that in time
	# asks another service, which then learns what was typed.
	@places path /api/places /api/places/names /api/places/named
	reverse_proxy @pages 127.0.0.1:3000 {
		import app 96
	}
	reverse_proxy @health 127.0.0.1:3000 {
		import app 4
	}
	reverse_proxy @national 127.0.0.1:3000 {
		import app 48
	}
	reverse_proxy @map 127.0.0.1:3000 {
		import app 64
	}
	reverse_proxy @storms 127.0.0.1:3000 {
		import app 48
	}
	reverse_proxy @signin 127.0.0.1:3000 {
		import app 160
	}
	reverse_proxy @own 127.0.0.1:3000 {
		import app 96
	}
	reverse_proxy @place 127.0.0.1:3000 {
		import app 224
	}
	reverse_proxy @places 127.0.0.1:3000 {
		import app 48
	}
	# 9. All the rest waits for other services: forecasters' notes, rivers, one warning's text...
	reverse_proxy 127.0.0.1:3000 {
		import app 160
	}
}
EOF
  if [ -n "$DOMAIN" ]; then
    # The Pro data server on the same machine: its own certificate (its address isn't behind Cloudflare), and
    # everything else as its own Caddy answers it (CORS, caching), from the local port it moved to.
    printf '\n%s {\n\treverse_proxy 127.0.0.1:%s\n}\n' "$DOMAIN" "$PRO_LOCAL_PORT" >>"$CADDYFILE.new"
  fi
  # Only once Caddy takes it (a mistyped address is enough): with one it doesn't take it wouldn't start any more. As its
  # own user, or files of root's could be left in its folder, and without root's settings, which point to folders of root's.
  if ! refused=$(runuser -u caddy -- env -i HOME=/var/lib/caddy PATH="$PATH" caddy validate --adapter caddyfile --config "$CADDYFILE.new" 2>&1); then
    rm -f "$CADDYFILE.new"
    { printf '%s\n' "$refused" | grep '^Error' || printf '%s\n' "$refused" | tail -n 1; } >&2
    echo "Caddy, which lets visitors in, doesn't take the new settings, so the old ones stay. One of these answers must be wrong: the app's domain ($APP_DOMAIN), the watcher's IP (${WATCHER_IP:-none})${DOMAIN:+, the domain of the Pro data server ($DOMAIN)}." >&2
    exit 1
  fi
  if [ -s "$CADDYFILE" ] && ! cmp -s "$CADDYFILE" "$CADDYFILE.new"; then
    before=$CADDYFILE.before-$(date +%F-%H%M%S)
    cp -p "$CADDYFILE" "$before"
    echo "Caddy gets new settings. Those from before are in $before; anything you had added to them by hand is only there now."
  fi
  CHANGED=yes
  mv -f "$CADDYFILE.new" "$CADDYFILE"
  # Nobody gets to the app without Caddy: it comes back by itself, and is the last to go when memory runs out.
  mkdir -p /etc/systemd/system/caddy.service.d
  cat >/etc/systemd/system/caddy.service.d/stormcentral.conf <<'EOF'
[Unit]
# However often it fails, say while the network comes up after a restart of the server: it's tried again.
StartLimitIntervalSec=0

[Service]
Restart=always
RestartSec=1
OOMScoreAdjust=-700
EOF
  systemctl daemon-reload
  systemctl enable caddy >/dev/null
  # The one running now gets it too: a restart would cut off whoever is being answered.
  choom -p "$(systemctl show -p MainPID --value caddy)" -n -700 >/dev/null 2>&1 || true
  systemctl reload caddy 2>/dev/null || systemctl restart caddy

  # Warnings for closed phones: the keys push services know this server by, made once and never shown. Phones register
  # with them, so with new ones every phone has to do that again. Nothing starts by itself:
  # PUSH_WATCH=send sends warnings, and "record" only writes down how late they come.
  if ! grep -q '^PUSH_PRIVATE_KEY=' "$APP_ENV"; then
    node -e 'const pair = require("node:crypto").createECDH("prime256v1"); pair.generateKeys(); console.log(`PUSH_PUBLIC_KEY=${pair.getPublicKey("base64url")}\nPUSH_PRIVATE_KEY=${pair.getPrivateKey("base64url")}`)' >>"$APP_ENV"
  fi
  grep -q '^PUSH_WATCH=' "$APP_ENV" || echo "PUSH_WATCH=off" >>"$APP_ENV"
  # Browsers (an iPhone's Home Screen, too) may register only with "on", and the website offers it only then: from the
  # next version of the app that is built after this was set. Set back to "off", it ends with the next start.
  grep -q '^PUSH_WEB=' "$APP_ENV" || echo "PUSH_WEB=off" >>"$APP_ENV"
  # How many phones and browsers there is room for. One address can add twenty a day, and made-up ones are gone after two
  # days, so before this is opened to everybody the number has to be far above what a few strangers can fill.
  grep -q '^PUSH_MAX_PHONES=' "$APP_ENV" || echo "PUSH_MAX_PHONES=50" >>"$APP_ENV"

  # The user's own from the start: root never writes there (app-deploy.sh says why).
  runuser -u "$SVC_USER" -- mkdir -p "$BASE/app"
  install -m 755 "$SRC/vps/app-deploy.sh" /usr/local/bin/stormcentral-app-deploy
  cat >/etc/systemd/system/stormcentral-app.service <<EOF
[Unit]
Description=Storm Central web app
After=network-online.target
Wants=network-online.target
# However often it fails, it's tried again.
StartLimitIntervalSec=0

[Service]
User=$SVC_USER
WorkingDirectory=$BASE/app/current
EnvironmentFile=$APP_ENV
Environment=NODE_ENV=production NEXT_TELEMETRY_DISABLED=1
# /var/lib/stormcentral-push: which warnings phones were told about, kept from one version of the app to the next.
StateDirectory=stormcentral-push
StateDirectoryMode=0700
# Which version it is comes from a file in the version's own folder. It's read here, as the app's user: systemd would read
# it as root, and a link there would hand the app what only root may see.
ExecStart=/bin/sh -c 'set -a; if [ -f .deploy.env ] && [ -r .deploy.env ]; then . ./.deploy.env; fi; exec $(command -v node) node_modules/next/dist/bin/next start -H 127.0.0.1 -p 3000'
Restart=always
RestartSec=3
# Nobody is answered while the old version stops. In a rush, 5 seconds is enough for every answer under way (10,365 of
# 10,365 at 250 a second), and leaves the new one 10 of the 15 seconds Caddy keeps visitors waiting.
TimeoutStopSec=5
# When memory runs out, anything else on this server goes first.
OOMScoreAdjust=-600

[Install]
WantedBy=multi-user.target
EOF
  cat >/etc/systemd/system/stormcentral-app-deploy.service <<'EOF'
[Unit]
Description=Update the Storm Central web app from main

[Service]
Type=oneshot
ExecStart=/usr/local/bin/stormcentral-app-deploy
# One takes 3 to 10 minutes. Whatever it hangs on, the next one gets its turn.
TimeoutStartSec=3600
# Building comes last: after the app itself (100, and 0 for memory) and our own radar map. It may use what they leave over.
CPUWeight=10
IOWeight=10
OOMScoreAdjust=800
# An update takes about 2.2 GB. From here on it moves its own memory to the swap file, instead of the app's.
MemoryMax=2400M
# A build stopped for its memory has failed, but the script goes on: it notes the commit, so it isn't built again and again.
OOMPolicy=continue
# Building needs the memory our own radar map has: app-deploy.sh stops the map for that long. However an update ends, the
# map goes on, unless somebody switched it off (disable).
ExecStopPost=-/bin/sh -c 'systemctl is-enabled -q stormcentral-mosaic && systemctl start --no-block stormcentral-mosaic'
ExecStopPost=-/bin/sh -c 'systemctl is-enabled -q stormcentral-next-hour.timer && systemctl start --no-block stormcentral-next-hour.timer'
# One that was cut off for its time is told at once (trouble.sh), and noted here: the next one starts in the same moment, so
# nobody who looks once a minute would ever see that this one failed.
ExecStopPost=-/bin/sh -c 'if [ "$SERVICE_RESULT" = timeout ]; then touch -d "1 hour ago" /var/lib/stormcentral/trouble/update-fails; fi'
EOF
  install -m 755 "$SRC/vps/trouble.sh" /usr/local/bin/stormcentral-trouble
  cat >/etc/systemd/system/stormcentral-trouble.service <<'EOF'
[Unit]
Description=Note what is wrong with this server, for the watcher

[Service]
Type=oneshot
ExecStart=/usr/local/bin/stormcentral-trouble
EOF
  cat >/etc/systemd/system/stormcentral-trouble.timer <<'EOF'
[Unit]
Description=Look every minute for what is wrong with this server

[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
AccuracySec=5s

[Install]
WantedBy=timers.target
EOF
  cat >/etc/systemd/system/stormcentral-app-deploy.timer <<'EOF'
[Unit]
Description=Check for a new Storm Central version every 5 minutes

[Timer]
OnBootSec=2min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
EOF
  # Our own radar map (mosaic/): a process of its own that writes files for the app to hand out, so nothing it does can
  # hold up a warning or a page. It comes after the app and before an update's build for the processor, the disk and
  # memory, and never gets more than one core and 600 MB. app-deploy.sh builds it with each version of the app, stops it
  # while an update is being built, and starts the new one.
  RADAR_UNIT=/etc/systemd/system/stormcentral-mosaic.service
  if [ "$OWN_RADAR" = yes ]; then
    cat >"$RADAR_UNIT" <<EOF
[Unit]
Description=Storm Central's own radar map
After=network-online.target
Wants=network-online.target
# app-deploy.sh puts it there with the first version that has it.
ConditionPathExists=$BASE/app/mosaic.mjs

[Service]
User=$SVC_USER
# /var/lib/stormcentral/mosaic, where the app looks for it (src/lib/server/joined.ts).
StateDirectory=stormcentral/mosaic
# Large pieces of memory go back to the system instead of staying scattered over many small stores.
Environment=MALLOC_ARENA_MAX=2
ExecStart=$(command -v node) --max-old-space-size=200 $BASE/app/mosaic.mjs /var/lib/stormcentral/mosaic
Restart=always
RestartSec=10
Nice=5
CPUWeight=50
CPUQuota=100%
IOWeight=50
MemoryHigh=540M
MemoryMax=600M
OOMScoreAdjust=300
TasksMax=64
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes

[Install]
WantedBy=multi-user.target
EOF
  elif [ -f "$RADAR_UNIT" ]; then
    say "Turning our own radar map off"
    systemctl disable --now stormcentral-mosaic >/dev/null 2>&1 || true
    # Without its files the app is as if it had never been there.
    rm -rf "$RADAR_UNIT" /var/lib/stormcentral/mosaic
    # (As its user: "app" could be a link of theirs.)
    runuser -u "$SVC_USER" -- rm -f "$BASE/app/mosaic.mjs" || true
  fi
  # The chance of rain in the next hour (research/next-hour/): one short run for each new scan, every 10 minutes, that
  # leaves files for the app to hand out. Everything else on this server comes before it, an update's build too, and
  # systemd never starts a second run beside the first. app-deploy.sh installs it with the app and pauses it for a build.
  NEXT_HOUR_UNIT=/etc/systemd/system/stormcentral-next-hour
  if [ "$NEXT_HOUR" = yes ]; then
    cat >"$NEXT_HOUR_UNIT.service" <<EOF
[Unit]
Description=Storm Central's chance of rain in the next hour
After=network-online.target
Wants=network-online.target
# app-deploy.sh puts it there with the first version that has it.
ConditionPathExists=$BASE/app/next-hour/current/country.py

[Service]
Type=oneshot
User=$SVC_USER
# /var/lib/stormcentral/next-hour, where the app looks for it (src/lib/server/next-hour.ts).
StateDirectory=stormcentral/next-hour
Environment=MALLOC_ARENA_MAX=2 OMP_NUM_THREADS=1 OPENBLAS_NUM_THREADS=1 PYTHONDONTWRITEBYTECODE=1
ExecStart=$BASE/app/next-hour/current/venv/bin/python $BASE/app/next-hour/current/country.py now /var/lib/stormcentral/next-hour
# It ends by itself after 3 minutes or above 500 MB and leaves nothing half done. These are for when it can't.
TimeoutStartSec=200
# Stopped for an update's build: that's no fault.
SuccessExitStatus=SIGTERM
MemoryMax=700M
MemorySwapMax=0
OOMScoreAdjust=900
Nice=19
CPUWeight=5
CPUQuota=100%
IOSchedulingClass=idle
IOWeight=5
TasksMax=64
NoNewPrivileges=yes
ProtectSystem=strict
ProtectHome=yes
PrivateTmp=yes
EOF
    cat >"$NEXT_HOUR_UNIT.timer" <<'EOF'
[Unit]
Description=The chance of rain in the next hour, every 10 minutes

[Timer]
# NOAA has a scan every 2 minutes and needs about 1 for it.
OnCalendar=*:3/10
AccuracySec=10s

[Install]
WantedBy=timers.target
EOF
  elif [ -f "$NEXT_HOUR_UNIT.timer" ]; then
    say "Turning the chance of rain in the next hour off"
    systemctl disable --now stormcentral-next-hour.timer >/dev/null 2>&1 || true
    systemctl stop stormcentral-next-hour.service >/dev/null 2>&1 || true
    # Without its files the app is as if it had never been there.
    rm -rf "$NEXT_HOUR_UNIT.service" "$NEXT_HOUR_UNIT.timer" /var/lib/stormcentral/next-hour
    # (As its user: "app" itself could be a link of whoever got into the app.)
    runuser -u "$SVC_USER" -- rm -rf "$BASE/app/next-hour" || true
  fi
  systemctl daemon-reload
  systemctl enable stormcentral-app >/dev/null
  [ "$NEXT_HOUR" = yes ] && systemctl enable --now stormcentral-next-hour.timer >/dev/null
  [ "$OWN_RADAR" = yes ] && systemctl enable stormcentral-mosaic >/dev/null
  say "Building the web app (a few minutes the first time)"
  # When memory runs out, the build goes first, as when the timer starts it.
  # (It runs in this terminal, as the app's user. On older kernels a program can type into its terminal, so somebody who is
  # already inside the app could type here as root. From Linux 6.2 on that can be forbidden: dev.tty.legacy_tiocsti = 0.)
  # Ended after 90 minutes (20 may go by waiting for another update), or when this setup is stopped, with all it started:
  # what's left of one would hold the lock, and no update would come any more. So it's a process group of its own (timeout
  # makes it one), which Ctrl-C doesn't reach by itself.
  UPDATED=yes
  # With the limits it has when the timer starts it (stormcentral-app-deploy.service): or it would push the app's memory
  # out to the swap file, and have as much of the processor as the app. Where systemd can't do that, it goes without.
  limits=(systemd-run --scope --quiet --no-ask-password --slice=system.slice -p MemoryMax=2400M -p CPUWeight=10 -p IOWeight=10 -p OOMPolicy=continue)
  "${limits[@]}" true >/dev/null 2>&1 || limits=()
  "${limits[@]}" choom -n 800 -- timeout -k 30 "${UPDATE_LIMIT:-5400}" /usr/local/bin/stormcentral-app-deploy --force &
  run=$!
  trap 'kill "$run" 2>/dev/null; exit 130' INT TERM HUP
  wait "$run" || {
    case $? in 124 | 137) echo "The update wasn't through after 90 minutes and was ended." ;; esac
    UPDATED=""
  }
  trap - INT TERM HUP
  systemctl enable --now stormcentral-app-deploy.timer stormcentral-trouble.timer >/dev/null
  /usr/local/bin/stormcentral-trouble || true
  # Whether it's really there: it's installed last, and what goes wrong with it stops nothing else.
  NEXT_HOUR_FAULT=""
  if [ "$NEXT_HOUR" = yes ]; then
    # (Not as root: that folder belongs to the user the web app runs as.)
    if ! runuser -u "$SVC_USER" -- test -f "$BASE/app/next-hour/current/country.py"; then
      NEXT_HOUR_FAULT="it isn't installed (a line above says why)"
    elif ! runuser -u "$SVC_USER" -- "$BASE/app/next-hour/current/venv/bin/python" -c 'import cv2, numpy, onnxruntime, scipy.spatial' 2>/dev/null; then
      NEXT_HOUR_FAULT="its Python doesn't start"
    fi
  fi
fi

# ── Our own forecast ────────────────────────────────────────────────────────
# Only for the web app on this server, and only while app.env has NEXT_PUBLIC_OWN_FORECAST_FOR (stand-in or all; .env.example).
# Without that line, running this again takes everything of it away.
FC=/usr/local/lib/stormcentral-forecast
FC_DATA=/var/lib/stormcentral-forecast
FC_USER=stormcentral-forecast
FC_FOR=""
[ -n "$APP_DOMAIN" ] && FC_FOR=$(setting NEXT_PUBLIC_OWN_FORECAST_FOR "$APP_ENV")
case $FC_FOR in
"" | stand-in | all) ;;
*)
  warn "NEXT_PUBLIC_OWN_FORECAST_FOR in $APP_ENV is \"$FC_FOR\"; it can be stand-in or all. The forecast server stays off."
  FC_FOR=""
  ;;
esac
if [ -n "$FC_FOR" ]; then
  say "Our own forecast, for the app on this server ($FC_FOR)"
  [ "$(df --output=avail -BG /var/lib | tail -1 | tr -dc 0-9)" -ge 8 ] || warn "Less than 8 GB of disk is free; the forecast takes up to 4."
  # OWN_FORECAST_UPDATES=1 in app.env: one update between two whole runs instead of two, for 120 GB a month less.
  FC_UPDATES=$(setting OWN_FORECAST_UPDATES "$APP_ENV")
  [ "$FC_UPDATES" = 1 ] || FC_UPDATES=2
  # NEXT_PUBLIC_DRIVES=on in app.env: the weather along a drive (drive-server/), which needs a few more of NOAA's fields.
  DRIVES=0
  [ "$(setting NEXT_PUBLIC_DRIVES "$APP_ENV")" = on ] && DRIVES=1
  # A user of its own, which can read none of the app's settings.
  id "$FC_USER" >/dev/null 2>&1 || useradd --system --no-create-home --home-dir "$FC_DATA" --shell /usr/sbin/nologin "$FC_USER"
  mkdir -p "$FC"
  npm install --prefix "$FC" --no-audit --no-fund --silent @photostructure/tz-lookup@11.8.0 esbuild@0.28.2
  (cd "$SRC" && NODE_PATH=$FC/node_modules "$FC/node_modules/.bin/esbuild" forecast-server/serve.ts --bundle --platform=node --format=esm --target=node22 --outfile="$FC/serve.mjs" --log-level=warning)
  forecast_unit() { # forecast_unit NAME "Description" "arguments" < what else goes under [Service]
    {
      cat <<EOF
[Unit]
Description=$2
After=network-online.target
Wants=network-online.target

[Service]
User=$FC_USER
# Not without its line in the app's settings, also after a restart of the server. (+: read as root.)
ExecCondition=+/bin/grep -qE "^NEXT_PUBLIC_OWN_FORECAST_FOR=[\"']?(stand-in|all)" $APP_ENV
ExecStart=$(command -v node) $FC/serve.mjs$3
Environment=NODE_ENV=production FORECAST_DIR=$FC_DATA
StateDirectory=stormcentral-forecast
Restart=always
RestartSec=10
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
EOF
      cat
      printf '\n[Install]\nWantedBy=multi-user.target\n'
    } >"/etc/systemd/system/$1.service"
  }
  # On this machine only (127.0.0.1): the app asks it and hands the answer on.
  forecast_unit stormcentral-forecast "Storm Central's own forecast (answers)" "" <<EOF
Environment=FORECAST_HOST=127.0.0.1 FORECAST_PORT=8090
Nice=5
CPUWeight=50
MemoryMax=350M
OOMScoreAdjust=500
EOF
  # Loading comes after everything else here: it gets what nobody wants of the processor and the disk, one core at most,
  # goes first when memory runs out, and stops while a new version of the app is built.
  forecast_unit stormcentral-forecast-loader "Storm Central's own forecast (loads NOAA's runs)" " loader" <<EOF
Environment=FORECAST_YIELD_TO=/usr/local/bin/stormcentral-app-deploy FORECAST_UPDATES=$FC_UPDATES FORECAST_DRIVE=$DRIVES
Nice=19
CPUWeight=idle
CPUQuota=100%
IOWeight=1
IOSchedulingClass=idle
MemoryMax=450M
# The most there is. Linux counts size too, so a build over about 1 GB still goes before it; by then loading has stopped for the build.
OOMScoreAdjust=1000
# A load stopped for its memory has failed, but the loader goes on: it notes that, and waits before the next try.
OOMPolicy=continue
EOF
  systemctl daemon-reload
  systemctl enable stormcentral-forecast stormcentral-forecast-loader >/dev/null 2>&1
  systemctl restart stormcentral-forecast stormcentral-forecast-loader
else
  DRIVES=0
  [ -z "$APP_DOMAIN" ] || [ "$(setting NEXT_PUBLIC_DRIVES "$APP_ENV")" != on ] ||
    warn "NEXT_PUBLIC_DRIVES is on in $APP_ENV, but the weather along a drive needs our own forecast: NEXT_PUBLIC_OWN_FORECAST_FOR has to be there too."
fi

# ── The weather along a drive ───────────────────────────────────────────────
# A process of its own, so that neither the roads' memory nor a long drive can take the forecast along.
if [ "$DRIVES" = 1 ]; then
  say "The weather along a drive"
  (cd "$SRC" && NODE_PATH=$FC/node_modules "$FC/node_modules/.bin/esbuild" drive-server/serve.ts --bundle --platform=node --format=esm --target=node22 --outfile="$FC/drive.mjs" --log-level=warning)
  # The roads (some 40 MB) come from a release here, made by .github/workflows/drive-roads.yml. A file that isn't what its
  # sum says is never used, and the one before stays.
  cat >/usr/local/bin/stormcentral-drive-roads <<EOF
#!/usr/bin/env bash
set -euo pipefail
FROM=\${DRIVE_ROADS_FROM:-https://github.com/KingCreeper531/StormCentral/releases/download/drive-roads}
TO=$FC/roads.bin
want=\$(curl -fsSL -m 60 --retry 3 "\$FROM/roads.bin.sha256" | cut -c1-64)
[[ "\$want" =~ ^[0-9a-f]{64}\$ ]] || { echo "No sum for the roads"; exit 1; }
[ -f "\$TO" ] && [ "\$(sha256sum "\$TO" | cut -c1-64)" = "\$want" ] && exit 0
trap 'rm -f "\$TO.new"' EXIT
curl -fsSL -m 900 --retry 3 "\$FROM/roads.bin.gz" | gunzip >"\$TO.new"
[ "\$(sha256sum "\$TO.new" | cut -c1-64)" = "\$want" ] || { echo "The roads aren't what their sum says; keeping the ones from before"; exit 1; }
chmod 644 "\$TO.new"
mv "\$TO.new" "\$TO"
# Also when it has never run: it waits for these.
systemctl restart stormcentral-drive
EOF
  chmod 755 /usr/local/bin/stormcentral-drive-roads
  forecast_unit stormcentral-drive "Storm Central's weather along a drive" "" <<EOF
Environment=DRIVE_HOST=127.0.0.1 DRIVE_PORT=8091 DRIVE_ROADS=$FC/roads.bin
# Not without the roads.
ExecCondition=/usr/bin/test -s $FC/roads.bin
Nice=5
CPUWeight=50
MemoryMax=400M
# Before the forecast, after a build of the app.
OOMScoreAdjust=650
EOF
  sed -i "s#^ExecStart=.*#ExecStart=$(command -v node) --max-old-space-size=96 $FC/drive.mjs#" /etc/systemd/system/stormcentral-drive.service
  cat >/etc/systemd/system/stormcentral-drive-roads.service <<EOF
[Unit]
Description=Fetch newer roads for Storm Central's weather along a drive

[Service]
Type=oneshot
ExecStart=/usr/local/bin/stormcentral-drive-roads
EOF
  cat >/etc/systemd/system/stormcentral-drive-roads.timer <<EOF
[Unit]
Description=Look for newer roads once a day

[Timer]
OnCalendar=*-*-* 10:40
RandomizedDelaySec=1h
Persistent=true

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  /usr/local/bin/stormcentral-drive-roads || warn "The roads couldn't be fetched, so there's no weather along a drive yet; it tries again every day."
  systemctl enable stormcentral-drive >/dev/null 2>&1
  systemctl enable --now stormcentral-drive-roads.timer >/dev/null 2>&1
  [ ! -s "$FC/roads.bin" ] || systemctl restart stormcentral-drive
elif [ -f /etc/systemd/system/stormcentral-drive.service ]; then
  say "Taking the weather along a drive away"
  systemctl disable --now stormcentral-drive-roads.timer stormcentral-drive >/dev/null 2>&1 || true
  rm -f /etc/systemd/system/stormcentral-drive.service /etc/systemd/system/stormcentral-drive-roads.{service,timer} /usr/local/bin/stormcentral-drive-roads "$FC/roads.bin" "$FC/drive.mjs"
  systemctl daemon-reload
  systemctl reset-failed stormcentral-drive stormcentral-drive-roads >/dev/null 2>&1 || true
fi

if [ -z "$FC_FOR" ] && { [ -d "$FC" ] || [ -f /etc/systemd/system/stormcentral-forecast.service ]; }; then
  say "Taking the forecast server away"
  systemctl disable --now stormcentral-forecast-loader stormcentral-forecast >/dev/null 2>&1 || true
  rm -rf /etc/systemd/system/stormcentral-forecast.service /etc/systemd/system/stormcentral-forecast-loader.service "$FC" "$FC_DATA"
  systemctl daemon-reload
  systemctl reset-failed stormcentral-forecast stormcentral-forecast-loader >/dev/null 2>&1 || true
  if id "$FC_USER" >/dev/null 2>&1; then userdel "$FC_USER"; fi
fi

# ── Failover watcher ────────────────────────────────────────────────────────
if [ -n "$WATCH_DOMAIN" ]; then
  say "Failover watcher for $WATCH_DOMAIN"
  CF=https://api.cloudflare.com/client/v4
  # The token goes through a pipe: every user here can read the command lines of all processes.
  cfapi() { curl -sS -m 20 -H @<(printf 'Authorization: Bearer %s\n' "$CF_API_TOKEN") -H "Content-Type: application/json" "$@"; }
  # The zone is the longest suffix of the domain that Cloudflare knows.
  ZONE_ID="" ZONE_NAME="" d=$WATCH_DOMAIN
  while [[ "$d" == *.* ]]; do
    d=${d#*.}
    z=$(cfapi "$CF/zones?name=$d" | jq -r '.result[0].id // empty')
    [ -n "$z" ] && { ZONE_ID=$z ZONE_NAME=$d; break; }
  done
  [ -n "$ZONE_ID" ] || { echo "Cloudflare doesn't list a zone for $WATCH_DOMAIN with that token." >&2; exit 1; }
  echo "Cloudflare zone: $ZONE_NAME"
  # "Full" SSL: Cloudflare encrypts to both the app server (Caddy's own certificate) and the backup.
  cfapi -X PATCH "$CF/zones/$ZONE_ID/settings/ssl" --data '{"value":"full"}' | jq -e .success >/dev/null ||
    warn "Couldn't set the zone's SSL mode to Full (token without Zone Settings Edit?). The app server and the backup need it."
  # Cache the app's feeds at Cloudflare as the app's own headers say (private and no-store responses aren't), and its
  # page. Requests with one of these headers ask for the page's data or a piece of it instead and stay out of it
  # (Cloudflare writes the names in this map in lowercase, however they were sent). The page's rule is left out:
  #  - until the app server sends the header for it (next.config.ts): without that one, Next.js's own would have
  #    Cloudflare keep the page for a year;
  #  - while the zone's Always Online is on: Cloudflare then ignores how long the old page may be shown, and people would
  #    get it for as long as the app server is down instead of the page that says so (public/sw.js).
  # Sending the rules replaces all of the zone's, so without a clear answer on what is there now, nothing is sent.
  feeds_rule="Storm Central: cache the app's feeds" page_rule="Storm Central: cache the app's page" page_ready=false
  ahead_rule="Storm Central: cache the main screens asked for ahead" ahead_ready=false
  # When the app server doesn't answer now (it's being updated, say), that tells nothing: the rules there are stay.
  page_keep=false ahead_keep=false
  heads() { curl -sk -m 20 --resolve "$WATCH_DOMAIN:443:$WATCH_IP" "$@" 2>/dev/null || true; }
  answered() { grep -qE '^HTTP/[0-9.]+ [23]' <<<"$1"; }
  says_how_long() { grep -qi '^cloudflare-cdn-cache-control: public' <<<"$1"; }
  page=$(heads -I "https://$WATCH_DOMAIN/")
  if ! answered "$page"; then
    page_keep=true ahead_keep=true
    warn "The app on $WATCH_IP doesn't answer right now, so Cloudflare's rules for keeping its pages stay as they are. Run this again once it does."
  elif ! says_how_long "$page"; then
    warn "The app on $WATCH_IP doesn't say yet how long Cloudflare may keep its page, so the page's cache rule is left out. Running this again after the app's next update adds it."
  elif always=$(cfapi "$CF/zones/$ZONE_ID/settings/always_online" | jq -r 'select(.success == true) | .result.value' 2>/dev/null) || true; [ "$always" != on ] && [ "$always" != off ]; then
    warn "Cloudflare didn't say whether Always Online is on for $ZONE_NAME, so the page's cache rule is left out. Running this again adds it."
  elif [ "$always" = on ]; then
    warn "Always Online is on for $ZONE_NAME, which would hide that the app server is down, so the page's cache rule is left out. Running this again with it off adds it."
  else
    page_ready=true
    # The main screens' data (next.config.ts): only once the app says how long, for the same reason.
    ahead=$(heads -IL -H "rsc: 1" -H "next-router-prefetch: 1" "https://$WATCH_DOMAIN/news")
    if ! answered "$ahead"; then ahead_keep=true; elif says_how_long "$ahead"; then ahead_ready=true; fi
  fi
  rules=$(cfapi "$CF/zones/$ZONE_ID/rulesets/phases/http_request_cache_settings/entrypoint" | jq -c '
    if .success == true and (.result | type) == "object" then [.result.rules[]? | {expression, action, action_parameters, description, enabled}]
    elif .success == false and any(.errors[]?; .code == 10003) then [] # the zone has none yet
    else empty end' 2>/dev/null) || rules=""
  if [ -z "$rules" ]; then
    warn "Cloudflare didn't say which cache rules $ZONE_NAME has, so they stay as they are. Run this again (is the token allowed Cache Rules Edit?)."
  else
    body=$(jq -nc --argjson r "$rules" --arg feeds "$feeds_rule" --arg page "$page_rule" --arg h "$WATCH_DOMAIN" --argjson ready "$page_ready" --arg ahead "$ahead_rule" --argjson aheadready "$ahead_ready" --argjson pagekeep "$page_keep" --argjson aheadkeep "$ahead_keep" '
      def rule($name; $where): {description: $name, enabled: true, action: "set_cache_settings",
        expression: ("(http.host eq \"" + $h + "\" and " + $where + ")"),
        action_parameters: {cache: true, edge_ttl: {mode: "bypass_by_default"}, browser_ttl: {mode: "respect_origin"}}};
      {rules: ([$r[] | select(.description != $feeds and (.description != $page or $pagekeep) and (.description != $ahead or $aheadkeep))]
        + [rule($feeds; "starts_with(http.request.uri.path, \"/api/\")")]
        + if $ready then [rule($page; "http.request.uri.path eq \"/\" and not http.request.uri.query contains \"_rsc=\"" + (["rsc", "next-router-prefetch", "next-router-segment-prefetch"] | map(" and not has_key(http.request.headers, \"" + . + "\")") | add))] else [] end
        + if $aheadready then [rule($ahead; "http.request.uri.path in {\"/\" \"/news\" \"/settings\" \"/community\" \"/alerts\" \"/history\"} and starts_with(http.request.uri.query, \"_rsc=\") and any(http.request.headers[\"rsc\"][*] eq \"1\") and has_key(http.request.headers, \"next-router-prefetch\") and not has_key(http.request.headers, \"next-router-state-tree\")")] else [] end)}')
    cfapi -X PUT "$CF/zones/$ZONE_ID/rulesets/phases/http_request_cache_settings/entrypoint" --data "$body" | jq -e .success >/dev/null ||
      warn "Couldn't add the cache rules (token without Cache Rules Edit?). The app works without them, just slower and with more load on the server."
  fi

  umask 077
  cat >"$CONF/failover.env" <<EOF
CF_API_TOKEN=$CF_API_TOKEN
CF_ZONE_ID=$ZONE_ID
APP_DOMAIN=$WATCH_DOMAIN
APP_IP=$WATCH_IP
BACKUP_HOST=$BACKUP_HOST
NTFY_TOPIC=$NTFY_TOPIC
EOF
  umask 022
  install -m 755 "$SRC/vps/failover.sh" /usr/local/bin/stormcentral-failover
  install -m 755 "$SRC/vps/trouble-tells.sh" /usr/local/bin/stormcentral-trouble-tells
  cat >/etc/systemd/system/stormcentral-failover.service <<'EOF'
[Unit]
Description=Storm Central failover check

[Service]
Type=oneshot
ExecStart=/usr/local/bin/stormcentral-failover
# After it: the switch to the backup never waits for this.
ExecStartPost=-/usr/local/bin/stormcentral-trouble-tells
EOF
  cat >/etc/systemd/system/stormcentral-failover.timer <<'EOF'
[Unit]
Description=Check the Storm Central app server every minute

[Timer]
OnBootSec=1min
OnUnitActiveSec=1min
AccuracySec=5s

[Install]
WantedBy=timers.target
EOF
  systemctl daemon-reload
  systemctl enable --now stormcentral-failover.timer >/dev/null
  /usr/local/bin/stormcentral-failover || true
fi

# ── Done ────────────────────────────────────────────────────────────────────
if [ -n "$APP_DOMAIN" ]; then
  # As a visitor gets to it: by its public address, through Cloudflare, over IPv4. And here, past all that.
  says() { jq -r 'select(.ok == true) | .host // "server"' 2>/dev/null || true; }
  # (-f: or an error page of the first try would stand in front of the good answer.)
  public=$(curl -4 -sf -m 15 --retry 4 --retry-delay 3 --retry-all-errors "https://$APP_DOMAIN/api/health" | says) || public=""
  here=$(curl -sk -m 15 --resolve "$APP_DOMAIN:443:127.0.0.1" "https://$APP_DOMAIN/api/health" | says) || here=""
  if [ -z "$here" ]; then
    say "NOT DONE: the app doesn't answer on this server"
    echo "Run the same command again. If that doesn't help, this says why: sudo journalctl -u stormcentral-app -u caddy -n 60"
  elif [ -z "$UPDATED" ]; then
    say "NOT DONE: the update didn't go through (the reason is above)"
    echo "The app goes on with the version it had. Run the same command again."
  else
    say "Done"
  fi
  if [ "$public" = server ]; then
    echo "The app answers at https://$APP_DOMAIN."
  elif [ -n "$public" ]; then
    echo "https://$APP_DOMAIN answers, but from the backup copy. The watcher switches back once this server has been well for 5 minutes."
  elif [ -n "$here" ]; then
    warn "The app runs here, but https://$APP_DOMAIN doesn't answer from outside."
    echo "On a new server that's normal until its address points here (the watcher does that; without one, set the A record at Cloudflare to this server's IP). If people could use it before, run the same command again."
  fi
else
  say "Done"
fi
if [ -n "$DOMAIN" ]; then
  cat <<EOF
Pro data server:  https://$DOMAIN/index.json   (products appear within a few minutes)
  The web app on this server already uses it. Any other build needs NEXT_PUBLIC_PRO_SERVER=https://$DOMAIN
  (the release workflow takes it from the repository variable PRO_SERVER_URL).
  Logs:  cd $SRC/pro-server && docker compose logs -f processor
EOF
fi
if [ -n "$APP_DOMAIN" ]; then
  cat <<EOF
Web app:  running $(timeout 5 runuser -u "$SVC_USER" -- head -c 7 "$BASE/app/deployed" 2>/dev/null | tr -cd 0-9a-f) behind Caddy; it updates itself from main every 5 minutes.
  Logs:     journalctl -u stormcentral-app -f        Updates: journalctl -u stormcentral-app-deploy -f
  For failover, run this setup on another server as the watcher, with this server's IP.
EOF
  if [ "$OWN_RADAR" = yes ]; then
    cat <<EOF
Our own radar map:  every scan of 144 radars, in /var/lib/stormcentral/mosaic; "joined" at https://$APP_DOMAIN/api/health says how new it is.
  Logs:     journalctl -u stormcentral-mosaic -f
  Stop:     sudo systemctl disable --now stormcentral-mosaic (the app then shows NOAA's map; a plain "stop" ends at the next look for updates)
  Go on:    sudo systemctl enable --now stormcentral-mosaic (running this setup does it too, unless you answer no to the map)
            Updates of the app don't renew the map while it's off, so it goes on as it was until the app's next one.
EOF
  fi
  if [ "$NEXT_HOUR" = yes ] && [ -n "$NEXT_HOUR_FAULT" ]; then
    warn "The chance of rain in the next hour doesn't run: $NEXT_HOUR_FAULT. Everything else does. To try again: the same command as now."
  elif [ "$NEXT_HOUR" = yes ]; then
    if [ "$(awk '/^MemAvailable:/ { print int($2 / 1024) }' /proc/meminfo)" -lt 900 ]; then
      warn "Little memory is free right now. The chance of rain in the next hour leaves out a run whenever it's under 900 MB."
    fi
    if [ "$(df --output=avail -BM /opt | tail -n 1 | tr -dc 0-9)" -lt 2000 ]; then warn "Less than 2 GB of disk is free: the next version of the chance of rain in the next hour may not fit."; fi
    cat <<EOF
Chance of rain in the next hour (an experiment):  every 10 minutes, in /var/lib/stormcentral/next-hour; "nextHour" at https://$APP_DOMAIN/api/health says how new it is.
  Logs:     journalctl -u stormcentral-next-hour
  Stop:     sudo systemctl disable --now stormcentral-next-hour.timer (it's gone from the map 15 minutes after its last scan; a plain "stop" ends at the next look for updates)
  Go on:    sudo systemctl enable --now stormcentral-next-hour.timer (running this setup does it too, unless you answer no to it)
EOF
  fi
fi
if [ -n "$FC_FOR" ]; then
  cat <<EOF
Own forecast ($FC_FOR):  the first run takes some 15 minutes to load, and longer while the app is being built.
  How it is:  curl -s http://127.0.0.1:8090/status
  Logs:       journalctl -u stormcentral-forecast-loader -f
  In the app: from its next version on; one built before the line was there doesn't ask for it.
  Off:        take NEXT_PUBLIC_OWN_FORECAST_FOR out of $APP_ENV and run this again.
EOF
fi
if [ -n "$WATCH_DOMAIN" ]; then
  cat <<EOF
Failover watcher:  checks $WATCH_DOMAIN on $WATCH_IP every minute; after 3 failures it points the address at $BACKUP_HOST.
  The backup's host has to accept $WATCH_DOMAIN as one of its domains, or it won't answer there.
  Logs:  journalctl -t stormcentral-failover -f
EOF
fi
if [ -n "$UPDATES" ]; then
  systemctl start apt-daily.timer apt-daily-upgrade.timer || true
  echo "Ubuntu's security updates install themselves once a day."
fi
own_updates
restart_needed
echo "Update everything later: run the same command again."
}

main "$@"
