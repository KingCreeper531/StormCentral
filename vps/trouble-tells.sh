#!/usr/bin/env bash
# Tells the owner of trouble on the app server through ntfy.sh, from the watcher, once a minute after the failover check
# (vps/failover.sh tells of a switch to the backup itself). Silent without NTFY_TOPIC.
#
# It asks the app server's /api/health (the weather service, the clock, our mails) and /trouble (memory, disk, builds, our own forecast: vps/trouble.sh).
# Each trouble is told once, when it has been there for a few minutes, and once more when it has been gone for ten. The
# same one isn't told again within six hours, and new trouble in four messages a day at most.
set -uo pipefail
# shellcheck disable=SC1090,SC1091
. "${FAILOVER_ENV:-/etc/stormcentral/failover.env}"
[ -n "${NTFY_TOPIC:-}" ] || exit 0
STATE=${TELLS_DIR:-/var/lib/stormcentral/tells}
mkdir -p "$STATE"
now=${NOW:-$(date +%s)}
GONE_AFTER=10
AGAIN_AFTER=$((6 * 3600))
A_DAY=4

ask() { curl -skf -m 10 --resolve "$APP_DOMAIN:443:$APP_IP" "https://$APP_DOMAIN$1"; }
# The topic goes to curl through a pipe: every user here can read the command lines of all processes.
send() { curl -sSf -m 10 -H "Title: Storm Central" -H "Priority: $1" -d "$2" -K <(printf 'url = "https://ntfy.sh/%s"\n' "$NTFY_TOPIC") >/dev/null; }
# (Left empty by a full disk or a power cut it counts as 0, as in failover.sh: a full disk is one of the troubles told.)
get() {
  local n
  n=$(cat "$STATE/$1" 2>/dev/null)
  [[ $n =~ ^[0-9]{1,12}$ ]] || n=0
  echo "$((10#$n))"
}

# How many minutes in a row it has to be there first. (The weather service has been silent for five by then. A new forecast
# server needs up to an hour for its first data, and a failed load is tried again after 15 minutes.)
patience() { case "$1" in weather-silent | build | mail) echo 1 ;; weather-refusing) echo 3 ;; forecast-old) echo 90 ;; forecast-load) echo 40 ;; forecast-line) echo 15 ;; *) echo 5 ;; esac; }
words() {
  case "$1" in
    weather-silent) echo "The weather service hasn't answered our server for 5 minutes. People see the last warnings with their time, then that they can't be checked." ;;
    weather-refusing) echo "The weather service refuses some of our server's questions (too many). Some people get only part of the warnings." ;;
    clock) echo "The app server's clock is wrong by $clock_off seconds. The app corrects for it; put it right with: sudo timedatectl set-ntp true" ;;
    mail) echo "Our mailbox has refused more than three mails in an hour, or didn't answer. Sign-in codes and links for a new password may not arrive; passwords still work. Why: journalctl -u stormcentral-app | grep 'mail]'" ;;
    memory) echo "The app server is short of memory: less than a tenth is left." ;;
    disk) echo "A disk on the app server is over 90 % full. With less than 2 GB left, updates stop." ;;
    build) echo "The newest version of the app wouldn't build or start. The one before goes on running. Why: journalctl -u stormcentral-app-deploy" ;;
    forecast-old) echo "Our own forecast has no data from the last 9 hours. From 14 hours on the Weather Service's stands in instead. Why: journalctl -u stormcentral-forecast-loader (on the second server, if it runs there)" ;;
    forecast-line) echo "Nothing has come from the second server for 15 minutes, so the app does without our own forecast. The app itself is well. Why, on the app server: sudo stormcentral-line" ;;
    forecast-load) echo "Loading our own forecast has failed for over half an hour. The last good one goes on. Why: journalctl -u stormcentral-forecast-loader (on the second server, if it runs there)" ;;
  esac
}
over() {
  case "$1" in
    weather-silent) echo "The weather service answers again." ;;
    weather-refusing) echo "The weather service no longer refuses our questions." ;;
    clock) echo "The app server's clock is right again." ;;
    mail) echo "Our mails go out again." ;;
    memory) echo "The app server has enough memory again." ;;
    disk) echo "The app server's disk has room again." ;;
    build) echo "The app is up to date again." ;;
    forecast-old) echo "Our own forecast has recent data again." ;;
    forecast-line) echo "The second server answers again." ;;
    forecast-load) echo "Our own forecast loads again." ;;
  esac
}

# What can't be asked isn't over, and isn't trouble of this kind: a server that's down is the failover check's to tell.
known="" there="" clock_off=0
if health=$(ask /api/health) && [ "$(jq -r '.ok // false' <<<"$health" 2>/dev/null)" = true ]; then
  if weather=$(jq -er '.weather // empty' <<<"$health"); then
    known+=" weather-silent weather-refusing"
    case "$weather" in silent) there+=" weather-silent" ;; refusing) there+=" weather-refusing" ;; esac
  fi
  if mail=$(jq -er '.mail // empty' <<<"$health"); then
    known+=" mail"
    if [ "$mail" = refused ]; then there+=" mail"; fi
  fi
  known+=" clock"
  clock_off=$(jq -r '(.clock | objects | .offBySeconds) // 0 | fabs | floor' <<<"$health" 2>/dev/null)
  if [ "${clock_off:=0}" != 0 ]; then there+=" clock"; fi
fi
if notes=$(ask /trouble) && at=$(head -1 <<<"$notes") && [[ $at =~ ^[0-9]+$ ]]; then
  # Written every minute: an old one says nothing of now. (By the two servers' clocks, which may differ.)
  if [ $((now - at)) -lt 900 ] && [ $((at - now)) -lt 900 ]; then
    known+=" memory disk build"
    kinds="memory disk build"
    if grep -qx forecast <<<"$notes"; then
      # While nothing comes from the second server, nobody knows how its forecast is: neither bad nor well again.
      if grep -qx forecast-line <<<"$notes"; then own=" forecast-line"; else own=" forecast-old forecast-load forecast-line"; fi
      known+=$own kinds+=$own
    fi
    for t in $kinds; do if grep -qx -- "$t" <<<"$notes"; then there+=" $t"; fi; done
  fi
fi

new="" gone=""
for t in $known; do
  case " $there " in
    *" $t "*)
      echo 0 >"$STATE/$t.gone"
      n=$(($(get "$t.seen") + 1))
      echo "$n" >"$STATE/$t.seen"
      if [ "$n" -ge "$(patience "$t")" ] && [ ! -f "$STATE/$t.told" ] && [ $((now - $(get "$t.last"))) -ge "$AGAIN_AFTER" ]; then new+=" $t"; fi
      ;;
    *)
      echo 0 >"$STATE/$t.seen"
      n=$(($(get "$t.gone") + 1))
      echo "$n" >"$STATE/$t.gone"
      if [ "$n" -ge "$GONE_AFTER" ] && [ -f "$STATE/$t.told" ]; then gone+=" $t"; fi
      ;;
  esac
done

# Noted once it was sent: what ntfy didn't take is tried again the next minute.
if [ -n "$gone" ]; then
  text=$(for t in $gone; do over "$t"; done)
  if send default "$text"; then for t in $gone; do rm -f "${STATE:?}/${t:?}.told"; done; fi
fi
if [ -n "$new" ]; then
  today=$(date -u -d "@$now" +%F)
  read -r day sent <<<"$(cat "$STATE/day" 2>/dev/null)"
  [ "$day" = "$today" ] && [[ $sent =~ ^[0-9]$ ]] || sent=0
  if [ "${sent:-0}" -lt "$A_DAY" ]; then
    text=$(for t in $new; do words "$t"; done)
    [ "$sent" -lt $((A_DAY - 1)) ] || text+=$'\n'"That's the last new trouble told today."
    if send high "$text"; then
      echo "$today $((sent + 1))" >"$STATE/day"
      for t in $new; do
        touch "$STATE/$t.told"
        echo "$now" >"$STATE/$t.last"
      done
    fi
  fi
fi
exit 0
