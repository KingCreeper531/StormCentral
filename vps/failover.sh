#!/usr/bin/env bash
# Failover for the self-hosted web app (stormcentral-failover.timer runs it every
# minute, on a server other than the app's own). It checks the app server
# directly; after 3 failed checks in a row it points the app's address at the
# backup (another copy of the app with the same code and database, on Vercel for
# example), and after 5 good checks in a row it points it back. Both through
# Cloudflare's API, with the record proxied, so the switch takes effect at once.
# A backup that doesn't say it's well is never switched to, and is left again: with
# the address on a dead one, people would get its host's error page instead of the
# app their browser has kept, which still brings the warnings (public/sw.js). Nor is
# anything switched while the app answers at its public address: then it's only this
# watcher's own way to the server that's broken.
#
# Settings: /etc/stormcentral/failover.env (vps/setup.sh writes it)
#   CF_API_TOKEN   Cloudflare token with DNS Edit on the zone (setup also needs Cache Rules and Zone Settings Edit)
#   CF_ZONE_ID     the zone's id
#   APP_DOMAIN     the app's address, e.g. app.example.com
#   APP_IP         the app server's public IPv4
#   BACKUP_HOST    the backup's host name
#   NTFY_TOPIC     optional: a notification through ntfy.sh on every switch, and when the app is up but its warnings
#                  for closed phones are late or refused (the backup never sends any, so nothing is switched for that)
set -uo pipefail

# shellcheck disable=SC1091
. /etc/stormcentral/failover.env
# In memory: on a disk that's full every note would be left empty, no three checks in a row would ever be counted, and
# nothing switched. A restart costs three minutes.
STATE=/run/stormcentral/failover
mkdir -p "$STATE"
CF=${CF_API:-https://api.cloudflare.com/client/v4}

# What a file in $STATE says. One left empty by a full disk or a power cut, or with anything else in it, counts as 0: as a
# number it would end this script, every minute from then on.
count() {
  local n
  n=$(cat "$STATE/$1" 2>/dev/null)
  [[ $n =~ ^[0-9]{1,12}$ ]] || n=0
  echo "$((10#$n))"
}

# Two runs at once, or right after each other (setup runs it by hand too), would count the same minute twice.
exec 9>"$STATE/lock"
flock -n 9 || exit 0
now=${FAILOVER_NOW:-$(date +%s)}
since=$((now - $(count ran)))
[ "$since" -ge 0 ] && [ "$since" -lt 20 ] && exit 0
echo "$now" >"$STATE/ran"

# The token and the topic go to curl through a pipe: every user here can read the command lines of all processes.
api() { curl -sS -m 20 -H @<(printf 'Authorization: Bearer %s\n' "$CF_API_TOKEN") -H "Content-Type: application/json" "$@"; }
log() { echo "$*"; logger -t stormcentral-failover "$*" 2>/dev/null || true; }
notify() { [ -n "${NTFY_TOPIC:-}" ] && curl -sS -m 10 -H "Title: Storm Central" -d "$*" -K <(printf 'url = "https://ntfy.sh/%s"\n' "$NTFY_TOPIC") >/dev/null || true; }

# The app server itself, bypassing Cloudflare (its certificate is Caddy's own, hence -k).
health=$(curl -skf -m 10 --resolve "$APP_DOMAIN:443:$APP_IP" "https://$APP_DOMAIN/api/health")
healthy() { grep -q '"ok":true' <<<"$health"; }
# The backup, by its own name, which it has whether or not the app's address leads to it.
backup_well() { copy=$(curl -sf -m 10 --retry 1 "https://$BACKUP_HOST/api/health") && grep -q '"ok":true' <<<"$copy"; }
# The app server through Cloudflare, as everybody reaches it. (Only while the address leads there.)
seen_by_all() { curl -sf -m 10 "https://$APP_DOMAIN/api/health" | jq -e '.ok == true and .host == "server"' >/dev/null 2>&1; }

records=$(api "$CF/zones/$CF_ZONE_ID/dns_records?name=$APP_DOMAIN")
record=$(jq -c '[.result[]? | select(.type == "A" or .type == "CNAME")][0] // empty' <<<"$records")
if [ -z "$record" ] && ! api "$CF/zones/$CF_ZONE_ID" | jq -e .success >/dev/null; then
  log "Can't reach Cloudflare's API; trying again next minute."
  exit 0
fi
mode=main
[ "$(jq -r '.type // ""' <<<"$record")" = CNAME ] && mode=backup
# Pointing somewhere else than either (set by hand, or the server's IP changed): treat it as needing the right address.
wrong=""
[ "$mode" = main ] && { [ "$(jq -r .content <<<"$record")" != "$APP_IP" ] || [ "$(jq -r .proxied <<<"$record")" != true ]; } && wrong=1

point() { # main | backup
  local type content body id
  if [ "$1" = main ]; then type=A content=$APP_IP; else type=CNAME content=$BACKUP_HOST; fi
  body=$(jq -nc --arg t "$type" --arg n "$APP_DOMAIN" --arg c "$content" '{type: $t, name: $n, content: $c, proxied: true, ttl: 1, comment: "Storm Central failover (vps/failover.sh)"}')
  id=$(jq -r '.id // ""' <<<"$record")
  # An IPv6 record for the name would block the CNAME (and bypass the switch): the app is served over IPv4 behind Cloudflare.
  for aaaa in $(jq -r '.result[]? | select(.type == "AAAA") | .id' <<<"$records"); do
    api -X DELETE "$CF/zones/$CF_ZONE_ID/dns_records/$aaaa" >/dev/null
  done
  if [ -n "$id" ]; then
    api -X PUT "$CF/zones/$CF_ZONE_ID/dns_records/$id" --data "$body"
  else
    api -X POST "$CF/zones/$CF_ZONE_ID/dns_records" --data "$body"
  fi | jq -e .success >/dev/null
}

if healthy; then
  echo 0 >"$STATE/fails"
  echo 0 >"$STATE/backup_fails"
  rm -f "$STATE/told_both" "$STATE/told_way"
  ok=$(($(count oks) + 1))
  echo "$ok" >"$STATE/oks"
  # No record yet (first run), or back to health after a failover: at once if the backup isn't well, there's nothing to wait for on it.
  if [ -z "$record" ] || [ -n "$wrong" ] || { [ "$mode" = backup ] && { [ "$ok" -ge 5 ] || ! backup_well; }; }; then
    if point main; then
      log "App server healthy: $APP_DOMAIN → $APP_IP."
      [ "$mode" = backup ] && notify "Back on the main server: $APP_DOMAIN is served by $APP_IP again."
    else
      log "Couldn't update the DNS record."
    fi
  fi
  push=$(jq -r '.push.state // "off"' <<<"$health" 2>/dev/null)
  late=$(count push_late)
  case "$push" in
    late | failing)
      late=$((late + 1))
      log "Warnings for closed phones: $push ($late in a row)."
      [ "$late" -eq 3 ] && notify "Warnings for closed phones are $push: $([ "$push" = late ] && echo "the server hasn't heard from the National Weather Service for a minute" || echo "the push service refuses them"). The app itself works, and phones still check by themselves."
      ;;
    *)
      [ "$late" -ge 3 ] && [ "${push:-off}" != off ] && notify "Warnings for closed phones work again."
      late=0
      ;;
  esac
  echo "$late" >"$STATE/push_late"
else
  echo 0 >"$STATE/oks"
  fails=$(($(count fails) + 1))
  echo "$fails" >"$STATE/fails"
  log "App server check failed ($fails in a row)."
  if backup_well; then
    echo 0 >"$STATE/backup_fails"
    echo "$(($(count backup_oks) + 1))" >"$STATE/backup_oks"
  else
    echo "$(($(count backup_fails) + 1))" >"$STATE/backup_fails"
    echo 0 >"$STATE/backup_oks"
  fi
  dead=$(count backup_fails)
  # One that was left has to be well three times in a row before it's used again.
  need=1
  [ -f "$STATE/left" ] && need=3
  if [ "$mode" = main ] && [ "$fails" -ge 3 ] && seen_by_all; then
    log "The app answers at its public address: only this server's way to $APP_IP is broken. Nothing switched."
    if [ ! -f "$STATE/told_way" ]; then
      touch "$STATE/told_way"
      notify "The watcher can't reach the app server directly, but the app answers at $APP_DOMAIN, so nothing is switched. Has the watcher's IP changed, or the server's firewall?"
    fi
  elif [ "$fails" -ge 3 ] && [ "$dead" -ge 3 ]; then
    log "The backup ($BACKUP_HOST) isn't answering either ($dead in a row)."
    did="NOTHING SWITCHED"
    if [ "$mode" = backup ]; then
      did="THE ADDRESS LEAVES THE COPY"
      touch "$STATE/left"
      if point main; then log "Leaving the backup: $APP_DOMAIN → $APP_IP."; else log "Couldn't update the DNS record."; fi
    fi
    # Told once for each time the server is down.
    if [ ! -f "$STATE/told_both" ]; then
      touch "$STATE/told_both"
      notify "SERVER DOWN, COPY DEAD, $did: the app server isn't answering, and the backup ($BACKUP_HOST) doesn't say it's well. Whoever has used the app before still gets warnings in it; nobody else gets in. If the backup comes back, it's switched to by itself."
    fi
  elif [ "$mode" = main ] && [ "$fails" -ge 3 ] && [ "$(count backup_oks)" -ge "$need" ]; then
    if point backup; then
      rm -f "$STATE/left" "$STATE/told_both"
      version=$(jq -r '.version // "" | tostring' <<<"$copy" 2>/dev/null | tr -cd 'A-Za-z0-9._-' | cut -c1-12)
      log "Failing over: $APP_DOMAIN → $BACKUP_HOST (version ${version:-unknown})."
      notify "The app server isn't answering, so $APP_DOMAIN now runs on the backup ($BACKUP_HOST, version ${version:-unknown}). It switches back by itself once the server is healthy for 5 minutes."
    else
      log "Couldn't update the DNS record to fail over."
    fi
  fi
fi
