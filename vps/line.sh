#!/usr/bin/env bash
# The encrypted line between the app's server (setup.sh) and the second one that works for it (worker.sh), over the SSH
# that is open there anyway. The app's server calls, never the other way round: the second one gets nothing that opens
# anything there. Its key may do one thing on the second server: reach the two addresses below. To the app, what runs there
# looks as if it ran here:
#   127.0.0.1:8190 here is 127.0.0.1:8090 there (our own forecast), 8191 is 8091 (the weather along a drive)
#   8192 is 8092 (radar pictures of other countries), over a connection of its own: a burst of pictures with one packet
#   lost would hold a forecast up for seconds (measured: 3.9 s instead of 0.3, at half a percent of loss)
#
# What each server has to know of the other is in a code of 72 characters that the other one shows: address, port and
# public key. It's no key to anything, but the address of the app's server is nobody else's business. A sum in it finds
# every mistake in copying.
#
# As a command, on either of the two servers (`sudo stormcentral-line`):
#   (nothing)   how the line is, this server's code, and asks for the other one's
#   <code>      takes that code
#   address IP  the address this server is reached at, when it can't tell that itself
#   none        ends the line and forgets the other server
# and on the app's server only, the switch:
#   on          the app uses our own forecast from now on, from the second server: when Open-Meteo refuses or is silent
#               (on choice: and in the list of sources; on all: and as the first choice). The app is built once more for it.
#   off         and back: as if there were no second server
# Taking a code changes nothing for the app. For the first time, on the app's server:
#   curl -fsSL https://raw.githubusercontent.com/KingCreeper531/StormCentral/main/vps/line.sh | sudo bash
LINE_USER=stormcentral-line
# The connections, each a service: its name and its ports, here:there.
LINES=("stormcentral-line 8190:8090 8191:8091" "stormcentral-line-radar 8192:8092")
# In front of an ed25519 key's own 32 bytes, as OpenSSH writes them.
KEY_HEAD=0000000b7373682d6564323535313900000020

# What a server's code says: CODE_IP, CODE_PORT and CODE_KEY. Or, in plain words, what's wrong with it.
tidy() { tr -d "[:space:]\"'\`" <<<"$1" | tr '[:lower:]' '[:upper:]'; }
# Reads what is pasted at the question WHAT, all of it: an empty line in front, words around the code, the code broken in two by
# a narrow window, twice the same. Left lying, the rest would be typed into the terminal. Sets PASTED.
read_paste() { # read_paste "Question"
  local more wait=0.5
  PASTED=""
  IFS= read -r -p "$1" PASTED </dev/tty || true
  # The rest of a code in two pieces may need a moment (and another Enter).
  while case $(tidy "$PASTED") in *SC[WA]*) if has_code "$PASTED"; then wait=0.5; else wait=3; fi ;; *) wait=0.5 ;; esac; IFS= read -r -t "$wait" more </dev/tty; do PASTED+=$'\n'$more; done
}
# Every piece of a text that looks like a code, one a line.
codes_in() {
  local t
  t=$(tidy "$1")
  while [[ $t =~ SC[WA][A-Z2-7]{69} ]]; do
    echo "${BASH_REMATCH[0]}"
    t=${t#*"${BASH_REMATCH[0]:0:3}"}
  done
}
has_code() {
  local c
  while read -r c; do if [ -n "$c" ] && { read_code W "$c" || read_code A "$c"; } >/dev/null; then return 0; fi; done <<<"$(codes_in "$1")"
  return 1
}
# find_code W|A TEXT: the code of that kind in it, as read_code reads one; or what's wrong.
find_code() {
  local c
  while read -r c; do if [ -n "$c" ] && read_code "$1" "$c" >/dev/null; then return 0; fi; done <<<"$(codes_in "$2")"
  c=$(codes_in "$2" | head -n 1)
  # Not a whole one: from where one begins.
  if [ -z "$c" ]; then
    c=$(tidy "$2")
    if [[ $c =~ SC[WA].* ]]; then c=${BASH_REMATCH[0]}; fi
  fi
  read_code "$1" "$c"
}
read_code() { # read_code W|A TEXT
  local t body sum
  t=$(tidy "$2")
  case $t in
    SC"$1"*) ;;
    SCW* | SCA*) echo "That is the code of this server itself. It's for the other one; here goes the one that the other one shows."; return 1 ;;
    *) echo "That isn't a server's code. One starts with SC$1 and has 72 letters and numbers."; return 1 ;;
  esac
  [ "${#t}" = 72 ] || { echo "The code isn't whole: it has ${#t} letters and numbers, and 72 are needed. Copy it again from its beginning to its end."; return 1; }
  body=$(printf '%s===' "${t:3}" | base32 -d 2>/dev/null | od -An -v -tx1 | tr -d ' \n') || body=""
  sum=$({ sed 's/../\\x&/g' <<<"${body:0:76}" | while IFS= read -r h; do printf '%b' "$h"; done; printf '%s' "$1"; } | sha256sum | cut -c1-10)
  [ "${#body}" = 86 ] && [ "${body:76}" = "$sum" ] || { echo "Something in the code isn't as it was made: a letter is wrong or two have changed places. Copy it again; don't type it."; return 1; }
  CODE=$t
  CODE_IP=$((16#${body:0:2})).$((16#${body:2:2})).$((16#${body:4:2})).$((16#${body:6:2}))
  CODE_PORT=$((16#${body:8:4}))
  CODE_KEY="ssh-ed25519 $({ printf '\0\0\0\013ssh-ed25519\0\0\0 '; sed 's/../\\x&/g' <<<"${body:12:64}" | while IFS= read -r h; do printf '%b' "$h"; done; } | base64 -w 0)"
}

hex() { od -An -v -tx1 | tr -d ' \n'; }
unhex() { local h=$1 out="" i; for ((i = 0; i < ${#h}; i += 2)); do out+="\\x${h:i:2}"; done; printf '%b' "$out"; }

# make_code W|A IP PORT "ssh-ed25519 AAAA…": the code of the second server (W) or the app's (A).
make_code() {
  local key body a b c d
  key=$(cut -d' ' -f2 <<<"$4" | base64 -d | hex)
  [ "${key:0:${#KEY_HEAD}}" = "$KEY_HEAD" ] && [ "${#key}" = 102 ] || { echo "That isn't an ed25519 key." >&2; return 1; }
  is_address "$2" || { echo "$2 isn't an address that others can call." >&2; return 1; }
  IFS=. read -r a b c d <<<"$2"
  body=$(printf '%02x%02x%02x%02x%04x%s' "$a" "$b" "$c" "$d" "$3" "${key:38}")
  printf 'SC%s%s\n' "$1" "$(unhex "$body$(unhex "$body" | cat - <(printf '%s' "$1") | sha256sum | cut -c1-10)" | base32 -w 0 | tr -d =)"
}

# An address as people write it: no part over 255, and no zero in front (010 would be read as 8).
is_address() {
  local o="(25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9]?[0-9])"
  [[ $1 =~ ^$o\.$o\.$o\.$o$ ]] && [[ $1 != 0.* && $1 != 127.* ]]
}
# The address this server is reached at from outside: the one it calls others from.
own_ip() { ip -4 route get "${1:-1.1.1.1}" 2>/dev/null | sed -n 's/.* src \([0-9.]*\).*/\1/p' | head -n 1; }
# One that others can call: none that is only for a network of one's own, or for no server at all.
is_public() { [[ $1 =~ ^[0-9]+(\.[0-9]+){3}$ ]] && [[ ! $1 =~ ^(0|10|127|169\.254|192\.168|172\.(1[6-9]|2[0-9]|3[01])|100\.(6[4-9]|[7-9][0-9]|1[01][0-9]|12[0-7])|22[4-9]|2[3-5][0-9])\. ]]; }
# The one that goes into this server's code: the one it was told (`stormcentral-line address …`), or its own.
my_address() {
  local ip
  ip=${ADDRESS:-$(own_ip)}
  if [ -z "${ADDRESS:-}" ] && ! is_public "$ip"; then
    echo "This server can't tell the address it's reached at from outside (it sees ${ip:-none}). It's on your hoster's page. Say it here, then the code comes:" >&2
    printf '\n  %sstormcentral-line address 203.0.113.9     (with that address)\n\n' "$(sudo_word)" >&2
    return 1
  fi
  echo "$ip"
}
sudo_word() { if [ -e "$CONF/app.env" ]; then echo "sudo "; fi; }
# The whole command to paste, for a server that may not have it yet: whole_command line.sh|worker.sh
whole_command() { printf '\n  curl -fsSL https://raw.githubusercontent.com/KingCreeper531/StormCentral/%s/vps/%s | sudo %sbash\n\n' "$(branch)" "$1" "$([ "$(branch)" = main ] || echo "STORMCENTRAL_BRANCH=$(branch) ")"; }
branch() { echo "${BRANCH:-${STORMCENTRAL_BRANCH:-main}}"; }

# Puts a file in its place only when it's another one. Says so: 0 when it was changed.
put() { # put FILE MODE OWNER < content
  local new
  new=$(mktemp "$1.XXXXXX")
  cat >"$new"
  chmod "$2" "$new"
  chown "$3" "$new"
  if cmp -s "$new" "$1"; then rm -f "$new"; return 1; fi
  mv -f "$new" "$1"
}

line_user() { # line_user HOME
  id "$LINE_USER" >/dev/null 2>&1 || useradd --system --no-create-home --home-dir "$1" --shell /usr/sbin/nologin "$LINE_USER"
}

# ── On the app's server ─────────────────────────────────────────────────────
LINE_DIR=/etc/stormcentral-line

# Its key, made once and never shown. Prints the public half.
line_key() {
  line_user "$LINE_DIR"
  mkdir -p "$LINE_DIR"
  chmod 755 "$LINE_DIR"
  if [ ! -s "$LINE_DIR/key" ] || [ ! -s "$LINE_DIR/key.pub" ]; then
    rm -f "$LINE_DIR/key" "$LINE_DIR/key.pub"
    ssh-keygen -q -t ed25519 -N "" -C "$LINE_USER" -f "$LINE_DIR/key" >/dev/null
  fi
  chown "$LINE_USER" "$LINE_DIR/key"
  chmod 400 "$LINE_DIR/key"
  cat "$LINE_DIR/key.pub"
}

# line_call IP PORT "ssh-ed25519 …": keeps the line to the second server up. What works isn't touched.
line_call() {
  local name ports p forwards known="" changed
  line_key >/dev/null
  if put "$LINE_DIR/known" 644 root:root <<<"stormcentral-worker $3"; then known=yes; fi
  for name in "${LINES[@]}"; do
    read -r name ports <<<"$name"
    forwards="" changed=$known
    for p in $ports; do forwards+=" -L 127.0.0.1:${p%:*}:127.0.0.1:${p#*:}"; done
    if put "/etc/systemd/system/$name.service" 644 root:root <<EOF; then changed=yes; fi
[Unit]
Description=Storm Central's line to its second server ($ports)
After=network-online.target
Wants=network-online.target
# However often it fails, it's tried again, after 1 to 15 seconds.
StartLimitIntervalSec=0

[Service]
User=$LINE_USER
# Without a word for 6 seconds the line counts as dead and is made anew. Only the server with the right key counts as the second one.
ExecStart=/usr/bin/ssh -N -T -4 -F /dev/null -i $LINE_DIR/key -p $2 -o IdentitiesOnly=yes -o BatchMode=yes -o ExitOnForwardFailure=yes -o ConnectTimeout=10 -o ServerAliveInterval=2 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=yes -o HostKeyAlias=stormcentral-worker -o HostKeyAlgorithms=ssh-ed25519 -o UserKnownHostsFile=$LINE_DIR/known -o GlobalKnownHostsFile=/dev/null -o UpdateHostKeys=no -o LogLevel=ERROR -o Compression=yes$forwards $LINE_USER@$1
Restart=always
RestartSec=1
RestartSteps=4
RestartMaxDelaySec=15
NoNewPrivileges=true
PrivateTmp=true
ProtectHome=true
ProtectSystem=strict
CapabilityBoundingSet=
MemoryMax=100M

[Install]
WantedBy=multi-user.target
EOF
    if [ -n "$changed" ]; then systemctl daemon-reload; fi
    systemctl enable "$name" >/dev/null 2>&1 || true
    if [ -n "$changed" ] || ! systemctl is-active -q "$name"; then systemctl restart "$name" || true; fi
  done
}

line_hang_up() {
  local name
  for name in "${LINES[@]}"; do
    name=${name%% *}
    [ -e "/etc/systemd/system/$name.service" ] || continue
    systemctl disable --now "$name" >/dev/null 2>&1 || true
    rm -f "/etc/systemd/system/$name.service"
    systemctl daemon-reload
    systemctl reset-failed "$name" >/dev/null 2>&1 || true
  done
  rm -f "$LINE_DIR/known"
}

# The state of a program there (or here): short, and only a short while waited for, whoever answers.
ask_program() { curl -s -m 4 --max-filesize 100000 "http://127.0.0.1:$1/status" 2>/dev/null | head -c 100000; }
# Whether the forecast on the second server answers through the line, for as long as it takes to come up.
line_answers() {
  local n
  for n in $(seq "${1:-10}"); do
    if ask_program 8190 | jq -e 'has("ok")' >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}

# ── On the second server ────────────────────────────────────────────────────
LINE_HOME=/var/lib/stormcentral-line
LINE_RULES=/etc/ssh/sshd_config.d/90-stormcentral-line.conf

# line_answer IP "ssh-ed25519 …": lets the app's server in, for these addresses only and from its own address only. No
# shell, no files, nothing else. (root's file in root's folder: whoever comes in by it can't change it.)
line_answer() {
  local p may=""
  line_user "$LINE_HOME"
  for p in $(tr ' ' '\n' <<<"${LINES[*]}" | grep :); do may+=",permitopen=\"127.0.0.1:${p#*:}\""; done
  mkdir -p "$LINE_HOME/.ssh"
  chown root:root "$LINE_HOME" "$LINE_HOME/.ssh"
  chmod 755 "$LINE_HOME" "$LINE_HOME/.ssh"
  if put "$LINE_HOME/.ssh/authorized_keys" 644 root:root <<<"from=\"$1\",restrict,port-forwarding$may,permitlisten=\"127.0.0.1:1\",command=\"/usr/sbin/nologin\" $2"; then
    # Who came in with another key is out, and doesn't pass for the one that's let in now.
    pkill -u "$LINE_USER" 2>/dev/null || true
  fi
  # permitopen says nothing about a port of one's own there (the port above is one that only root may open) or about the
  # system's sockets, so sshd itself is told, for this user alone. Whoever is logged in notices nothing.
  if put "$LINE_RULES" 644 root:root <<EOF; then
Match User $LINE_USER
	AllowTcpForwarding local
	AllowStreamLocalForwarding no
	AuthenticationMethods publickey
EOF
    mkdir -p /run/sshd
    if ! sshd -t; then rm -f "$LINE_RULES"; echo "sshd doesn't take the rules for the line." >&2; return 1; fi
    if systemctl is-active -q ssh; then systemctl reload ssh; fi
  fi
  # It may have tried for hours before it was let in, which looks like somebody guessing. (No standing exemption: root logs
  # in here with a password, and with its key the line never fails.)
  fail2ban-client unban "$1" >/dev/null 2>&1 || true
}
line_refuse() { rm -rf "$LINE_HOME/.ssh/authorized_keys" "$LINE_RULES"; pkill -u "$LINE_USER" 2>/dev/null || true; }
line_is_right() {
  local set
  set=$(sshd -T -C "user=$LINE_USER,host=app,addr=$1") || return 1
  grep -qx 'allowtcpforwarding local' <<<"$set" && grep -qx 'allowstreamlocalforwarding no' <<<"$set" && grep -qx 'pubkeyauthentication yes' <<<"$set" && grep -qx 'hostkey /etc/ssh/ssh_host_ed25519_key' <<<"$set" &&
    runuser -u "$LINE_USER" -- test -r "$LINE_HOME/.ssh/authorized_keys"
}

line_is_up() { pgrep -u "$LINE_USER" sshd >/dev/null 2>&1; }

# How our own forecast is on the second server, in a sentence. forecast_says PORT
# (Nothing the other server says is shown as it comes: a time and an age only if they can be, and of its trouble the first
# plain letters, on a line of their own: spaces enough would push what looks like a command to the start of a line.)
forecast_says() {
  local said
  said=$(ask_program "$1") || said=""
  [ -n "$said" ] || said='"nothing"'
  jq -rn 'input | (if .ok == true then
      if (.run | type) == "string" and (.run | test("^20[0-9]{2}-(0[1-9]|1[0-2])-(0[1-9]|[12][0-9]|3[01])T([01][0-9]|2[0-3]):[0-5][0-9][0-9:.]{0,8}Z$")) and (.ageHours | type) == "number" and .ageHours >= 0 and .ageHours < 1000
      then "Its forecast: from \(.run[0:10]) \(.run[11:16]) UTC, \(.ageHours * 10 | round / 10) hours old."
      else "It has a forecast, but says a time for it that can\u0027t be." end
    elif .trouble == null then "Its first forecast is being loaded. That takes about ten minutes." else "It has no forecast yet." end),
    (if .trouble != null then "The last load failed, and it tries again by itself. What it says about it:\n  \"\(.trouble | tostring | .[0:200] | gsub("[^A-Za-z0-9.,:()_-]+"; " ") | .[0:60])\"\nIf this still says so in an hour, send this line." else empty end)' <<<"$said" 2>/dev/null ||
    echo "Its forecast program doesn't answer. If this still says so in ten minutes, send this line and what this shows on the second server: journalctl -u stormcentral-forecast -n 20"
}
# Whether what runs here follows main (worker-update.sh). Says something only when it doesn't.
updates_say() {
  local fc=/usr/local/lib/stormcentral-forecast
  if [ -s "$fc/update-fails" ] && [ -n "$(find "$fc/update-fails" -mmin +60)" ]; then
    echo "New versions don't get through since $(date -u -r "$fc/update-fails" '+%F %H:%M') UTC: $(tail -c 300 "$fc/update-fails" | tail -n 1). What runs goes on. Running step 1 again may cure it:"
    whole_command worker.sh
  elif [ -e "$fc/newer" ]; then
    echo "What runs here has newer settings since step 1 was run. It goes on as it is; running step 1 again brings them:"
    whole_command worker.sh
  elif [ -e "$fc/looked" ] && [ -n "$(find "$fc/looked" -mmin +720)" ]; then
    echo "This server hasn't reached GitHub for new versions for over 12 hours. What runs goes on."
  fi
}

line_show_worker() { # line_show_worker [asks]: the other code is asked for right after
  local port at
  mkdir -p /run/sshd
  port=$(sshd -T 2>/dev/null | awk '$1 == "port" { print $2 }' | sort -n | head -n 1) || port=""
  echo
  if [ -z "$OTHER" ]; then echo "Not connected: the app's server isn't known here yet."; elif line_is_up; then echo "Connected: the app's server ($CODE_IP) is on the line."; else
    echo "Not connected: the app's server ($CODE_IP) is let in here, but isn't on the line right now. It calls again by itself every few seconds."
  fi
  if [ -e /etc/systemd/system/stormcentral-forecast.service ]; then forecast_says 8090; fi
  updates_say
  at=$(my_address) || return 0
  echo
  echo "This server's code, for the app's server (it holds this one's address: give it to nobody else):"
  printf '\n%s\n\n' "$(make_code W "$at" "${port:-22}" "$(cat /etc/ssh/ssh_host_ed25519_key.pub)")"
  if [ -z "$OTHER" ] || ! line_is_up; then
    echo "On the app's server, paste this line, and give it the code above when it asks:"
    whole_command line.sh
  fi
}

# ── As a command ────────────────────────────────────────────────────────────
# What this server knows of the other: OTHER (its code), ADDRESS (its own, when it was told), and on the app's
# server FORECAST (on or off: the switch) and ADDED (yes: the line in the app's settings is the switch's).
LINE_STATE=/etc/stormcentral-line/state
line_load() {
  OTHER="" FORECAST=off ADDED="" ADDRESS=""
  # shellcheck disable=SC1090
  if [ -f "$LINE_STATE" ]; then . "$LINE_STATE"; fi
}
line_save() {
  mkdir -p "${LINE_STATE%/*}"
  printf 'OTHER=%q\nFORECAST=%q\nADDED=%q\nADDRESS=%q\n' "$OTHER" "$FORECAST" "$ADDED" "$ADDRESS" >"$LINE_STATE.new"
  mv -f "$LINE_STATE.new" "$LINE_STATE"
}

CONF=${CONF:-/etc/stormcentral}
DROP_IN=/etc/systemd/system/stormcentral-app.service.d/workers.conf
LOCAL_UNITS=(stormcentral-forecast.service stormcentral-forecast-loader.service stormcentral-drive.service stormcentral-drive-roads.timer)
app_health() { curl -s -m 5 http://127.0.0.1:3000/api/health; }
# Starts the app anew and waits until it says so itself. Caddy keeps visitors waiting meanwhile.
app_again() { # app_again here|second [started]: it has just been started
  local n
  systemctl daemon-reload
  [ -n "${2:-}" ] || systemctl restart stormcentral-app
  for n in $(seq 40); do
    if app_health | jq -e --arg on "$1" '.ok and (($on == "here" and .workers.forecast.on != "second") or (.workers.forecast.on == $on and .workers.forecast.answers))' >/dev/null 2>&1; then return 0; fi
    sleep 1
  done
  return 1
}
local_units() { # local_units enable|disable: the ones that setup.sh installed here, if it did
  local u
  for u in "${LOCAL_UNITS[@]}"; do if [ -e "/etc/systemd/system/$u" ]; then systemctl "$1" --now "$u" >/dev/null 2>&1 || true; fi; done
}

# ── The switch ──────────────────────────────────────────────────────────────
APP=/opt/stormcentral/app
APP_USER=stormcentral
SETTING=NEXT_PUBLIC_OWN_FORECAST_FOR
as_app_user() { runuser -u "$APP_USER" -- "$@"; }
# How the app that runs now uses our own forecast: that's built into it. Nothing: not at all.
app_use() { app_health | jq -r '.workers.forecast.use // ""' 2>/dev/null || true; }
# Whether the app is pointed at the second server: by the files it starts with, whatever a broken-off run has written down.
switched() { [ "$FORECAST" = on ] || [ -e "$CONF/workers.env" ] || [ -e "$DROP_IN" ]; }
# What the app is to be told of the second server: only of the radar pictures when something there makes them.
wanted_env() {
  printf 'OWN_FORECAST_SERVER=http://127.0.0.1:8190\nDRIVE_SERVER=http://127.0.0.1:8191\n'
  if ask_program 8192 | jq -e 'type == "object"' >/dev/null 2>&1; then echo "ABROAD_RADAR_SERVER=http://127.0.0.1:8192"; fi
}
app_setting() { sed -n "s/^$SETTING=//p" "$CONF/app.env" | tail -n 1 | tr -d "\"'[:space:]"; }
# Written beside it and put in its place whole: it holds the app's keys.
set_app_setting() { # set_app_setting VALUE, or nothing to take it out
  local new=$CONF/app.env.new
  (umask 077 && { grep -v "^$SETTING=" "$CONF/app.env" || true; [ -z "$1" ] || printf '%s=%s\n' "$SETTING" "$1"; } >"$new")
  # (The last line of a file saved without a line break: grep puts one there.)
  chown --reference="$CONF/app.env" "$new"
  chmod --reference="$CONF/app.env" "$new"
  mv -f "$new" "$CONF/app.env"
}

# Builds the version that runs once more, with the settings as they are now. An update builds into the folder that carries the
# version's name, and there the app is running: so it goes on in a copy of it first (hard links: no room, no time).
rebuild() {
  local cur
  (
    flock -w 1200 8 || { echo "An update of the app has been running for 20 minutes."; exit 1; }
    cur=$(as_app_user readlink -f "$APP/current") || exit 1
    case $cur in *-before) ;; *)
      as_app_user rm -rf "$cur-before"
      as_app_user cp -al "$cur" "$cur-before" || exit 1
      # Its files under /_next/static, as app-deploy.sh keeps them for each version.
      as_app_user rm -rf "$APP/static/${cur##*/}-before"
      as_app_user cp -al "$APP/static/${cur##*/}" "$APP/static/${cur##*/}-before" || true
      as_app_user ln -sfn "$cur-before" "$APP/current.new" && as_app_user mv -Tf "$APP/current.new" "$APP/current" || exit 1
      systemctl restart stormcentral-app
      as_app_user rm -f "$cur/.built"
      ;;
    esac
  ) 8>>/run/stormcentral-app-deploy.lock || return 1
  /usr/local/bin/stormcentral-app-deploy --force 8>&-
}

# What looks for trouble on this server once a minute has to ask for the forecast where it is. Got from where this script
# comes from, never out of the app's own folder: root runs it.
trouble_knows() {
  local tool=/usr/local/bin/stormcentral-trouble new
  if [ ! -e "$tool" ] || grep -q workers.env "$tool"; then return 0; fi
  new=$(mktemp)
  if curl -fsSL -m 30 --retry 3 "https://raw.githubusercontent.com/KingCreeper531/StormCentral/${STORMCENTRAL_BRANCH:-main}/vps/trouble.sh" -o "$new" && bash -n "$new" && grep -q workers.env "$new"; then
    install -m 755 "$new" "$tool"
    rm -f "$new"
    return 0
  fi
  rm -f "$new"
  return 1
}

switch_on() { # switch_on [stand-in|choice|all]
  local use=${1:-} was started="" drives=""
  was=$(app_setting)
  case $was in stand-in | choice | all) ;; *) was="" ;; esac
  use=${use:-${was:-stand-in}}
  case $use in stand-in | choice | all) ;; *) echo "It can be: on stand-in, on choice, or on all. Nothing was changed."; return 1 ;; esac
  if [ -z "$OTHER" ]; then echo "There's no second server yet. Take its code first: sudo stormcentral-line"; return 1; fi
  line_answers 10 || { echo "The second server doesn't answer right now. Nothing was changed."; return 1; }
  if [ "$(ask_program 8190 | jq -r .ok)" != true ]; then
    echo "The second server has no recent forecast yet; the first one takes about ten minutes. Nothing was changed."
    return 1
  fi
  if ! as_app_user test -f "$APP/current/src/lib/server/workers.ts"; then
    echo "The app that runs here doesn't know of a second server yet: it's older than that. Nothing was changed."
    return 1
  fi
  if grep -qE '^NEXT_PUBLIC_DRIVES=["'"'"']?on' "$CONF/app.env"; then
    if ! ask_program 8191 | jq -e .roads >/dev/null 2>&1; then
      echo "The app has the weather along a drive (NEXT_PUBLIC_DRIVES), and the second server doesn't answer for that yet. Nothing was changed."
      return 1
    fi
    drives=yes
  fi
  if ! trouble_knows; then
    echo "This server's own look for trouble (vps/trouble.sh) couldn't be brought up to date, and would tell of a forecast that is missing here. Nothing was changed."
    return 1
  fi
  if [ "$FORECAST" = on ] && [ "$was" = "$use" ] && [ -e "$DROP_IN" ] && [ "$(wanted_env)" = "$(cat "$CONF/workers.env" 2>/dev/null)" ] &&
    app_health | jq -e --arg use "$use" '.workers.forecast | .on == "second" and .answers and .use == $use' >/dev/null 2>&1; then
    echo "It's on already ($use). Nothing was changed."
    return 0
  fi
  mkdir -p "${DROP_IN%/*}"
  wanted_env >"$CONF/workers.env"
  printf '[Service]\nEnvironmentFile=-%s/workers.env\n' "$CONF" >"$DROP_IN"
  systemctl daemon-reload
  # Whose line it is, for the way back: only what this wrote is taken out again.
  if [ "$was" != "$use" ]; then
    [ -n "$was" ] || ADDED=yes
    set_app_setting "$use"
  fi
  # From here on it's under way: broken off, "on" goes on and "off" goes back.
  FORECAST=on
  line_save
  if [ "$(app_use)" != "$use" ]; then
    echo "The app is built once more, with our own forecast in it ($use). That takes 3 to 10 minutes; it goes on running meanwhile."
    if ! rebuild; then
      echo "That didn't work, so it's as before again."
      if [ -n "$was" ]; then set_app_setting "$was"; fi
      switch_off quietly
      return 1
    fi
    started=yes
  fi
  if app_again second "$started" && [ "$(app_use)" = "$use" ]; then
    # Never on both.
    local_units disable
    echo "Done. The app uses the forecast of the second server ($use). Back again: sudo stormcentral-line off"
    if [ -n "$drives" ]; then echo "The weather along a drive comes from there too."; else echo "The weather along a drive is off, as before (NEXT_PUBLIC_DRIVES)."; fi
  else
    echo "The app didn't get an answer from there, so it's as before again."
    if [ -n "$was" ]; then set_app_setting "$was"; fi
    switch_off quietly
    return 1
  fi
}
switch_off() {
  if ! switched; then echo "It's off already. Nothing was changed."; return 0; fi
  rm -f "$CONF/workers.env" "$DROP_IN"
  # Not built again for that: with nobody to ask, the app does what it did before, and its next update is without it.
  if [ "$ADDED" = yes ]; then set_app_setting ""; ADDED=""; fi
  FORECAST=off
  line_save
  local_units enable
  app_again here || echo "The app isn't back after 40 seconds. Why: journalctl -u stormcentral-app -n 40"
  [ -n "${1:-}" ] || echo "Done. The app is as it was without a second server."
}

# The switch works on when the window is closed: as a service of its own, whose words are shown here.
SWITCH=stormcentral-switch
switch_apart() {
  local said=/run/$SWITCH.said result=/run/$SWITCH.result shows
  if ! systemctl is-active -q "$SWITCH"; then
    rm -f "$result"
    : >"$said"
    # With the limits that an update of the app has (setup.sh).
    systemd-run --quiet --collect --unit "$SWITCH" -p StandardOutput="append:$said" -p StandardError="append:$said" -p MemoryMax=2400M -p OOMPolicy=continue -p OOMScoreAdjust=800 -p CPUWeight=10 -p IOWeight=10 \
      ${STORMCENTRAL_BRANCH:+-E "STORMCENTRAL_BRANCH=$STORMCENTRAL_BRANCH"} \
      /bin/bash -c '"$0" apart "$@"; echo $? >'"$result" /usr/local/bin/stormcentral-line "$@"
  else
    echo "It's under way already, from another window. This is what it says:"
  fi
  tail -n +1 -f "$said" &
  shows=$!
  while systemctl is-active -q "$SWITCH"; do sleep 1; done
  sleep 1
  kill "$shows" 2>/dev/null || true
  wait "$shows" 2>/dev/null || true
  [ "$(cat "$result" 2>/dev/null)" = 0 ]
}

# Why the line isn't up, by what ssh said since the other server's code was taken.
line_why() {
  local said last
  said=$(journalctl -u stormcentral-line --since "@$(stat -c %Y "$LINE_DIR/known")" -o cat --no-pager 2>/dev/null | grep -oE 'Host key verification failed|Permission denied|timed out|refused|No route|unreachable') || said=""
  last=$(tail -n 1 <<<"$said")
  case $last in
    "Host key"*) echo "The server at that address isn't the one whose code was taken: it was set up again, or the address belongs to another one now. It needs its new code (below)." ;;
    "Permission"*) echo "It answers there, but doesn't let this server in yet: it needs this server's code (below)." ;;
    "") echo "It has just begun to call. Look again in a minute." ;;
    *)
      if grep -q "^Permission" <<<"$said"; then
        # What guards it against guessed passwords takes calls without the right key for that.
        echo "It didn't let this server in, and after many tries it doesn't answer it for a while. It needs this server's code (below); then it answers again at once."
      else
        echo "Nobody answers at that address. Is the second server on? If it has a new address, it needs its new code (below)."
      fi
      ;;
  esac
}

line_status() { # 1: not connected
  local up=1
  if line_answers "${1:-5}"; then
    up=0
    echo "Connected to the second server ($CODE_IP)."
    forecast_says 8190
    if ask_program 8191 | jq -e .roads >/dev/null 2>&1; then echo "The weather along a drive answers there too."; else echo "The weather along a drive doesn't run there (yet)."; fi
  elif systemctl is-active -q stormcentral-line || systemctl show -p SubState --value stormcentral-line | grep -x auto-restart >/dev/null; then
    echo "Not connected to the second server ($CODE_IP). It tries again by itself every few seconds."
    line_why
  else
    echo "Not connected to the second server ($CODE_IP), and the line doesn't start. Send what this shows: journalctl -u stormcentral-line -n 20"
  fi
  if switched; then
    echo "The app uses its forecast ($(app_use)). Back again: sudo stormcentral-line off"
    [ "$up" = 0 ] || echo "Until the line is back, the app does without it: Open-Meteo, and when that is silent the National Weather Service."
  else
    echo "The app doesn't use its forecast. That's switched on later, with: sudo stormcentral-line on"
  fi
  return "$up"
}

line_show_app() {
  local at
  at=$(my_address) || return 0
  echo "This server's code, for the second server (it holds this one's address: give it to nobody else):"
  printf '\n%s\n\n' "$(make_code A "$at" 22 "$(line_key)")"
  echo "Now on the second server. Type this there, and give it the code above when it asks:"
  printf '\n  stormcentral-line\n\n'
}

# Asks for the other server's code until one is right, or nothing more is typed. Sets CODE, empty for none.
ask_code() { # ask_code W|A "Question"
  CODE=""
  while { : </dev/tty; } 2>/dev/null; do
    read_paste "$2"
    if [ -z "$(tidy "$PASTED")" ]; then CODE=""; return 0; fi
    # (On this screen the owner's own code stands right above.)
    if find_code "$1" "$PASTED"; then return 0; fi
    CODE=""
  done
}

line_command() {
  local what=${1:-} role other tool question
  if [ "$(id -u)" != 0 ]; then
    echo "This has to run as root. Paste this instead:" >&2
    if [ -x /usr/local/bin/stormcentral-line ]; then printf '\n  sudo stormcentral-line\n\n' >&2; else whole_command line.sh >&2; fi
    return 1
  fi
  if [ -e "$CONF/app.env" ]; then role=app other=W; elif [ -e "$CONF/worker.env" ]; then role=worker other=A; else
    echo "This server isn't set up yet, so there's nothing to connect. Nothing was changed. If it's the new one, run step 1 here first:" >&2
    whole_command worker.sh >&2
    return 1
  fi
  line_load
  # shellcheck disable=SC1091
  if [ "$role" = worker ]; then . "$CONF/worker.env"; fi
  for tool in ssh:openssh-client jq:jq curl:curl ip:iproute2; do command -v "${tool%:*}" >/dev/null || apt-get -o DPkg::Lock::Timeout=300 install -y -q "${tool#*:}" >/dev/null; done
  case $what in
    on | off)
      if [ "$role" = worker ]; then echo "That is switched on the app's server."; return 1; fi
      # The command that runs may be newer than the one that is installed, or only piped in.
      if [ "$(readlink -f "$0")" != /usr/local/bin/stormcentral-line ]; then install -m 755 "$0" /usr/local/bin/stormcentral-line; fi
      switch_apart "$@"
      return
      ;;
    apart)
      shift
      if [ "$1" = on ]; then switch_on "${2:-}"; else switch_off; fi
      return
      ;;
    none)
      if [ "$role" = worker ]; then line_refuse; else
        if switched; then switch_off; fi
        line_hang_up
      fi
      OTHER=""
      line_save
      echo "The other server is forgotten here."
      return 0
      ;;
    address)
      if ! is_address "${2:-}"; then echo "It needs an address like 203.0.113.9 behind it. Nothing was changed."; return 1; fi
      ADDRESS=$2
      line_save
      echo "This server's address is $ADDRESS now."
      what=""
      ;;
  esac
  CODE_IP=""
  # A run that was broken off may have left the code and no line: made (again) whenever this runs. One that works isn't touched.
  if [ -n "$OTHER" ] && read_code "$other" "$OTHER"; then
    if [ "$role" = app ]; then line_call "$CODE_IP" "$CODE_PORT" "$CODE_KEY"; else line_answer "$CODE_IP" "$CODE_KEY"; fi
  fi
  if [ -z "$what" ]; then
    question="The code that the other server showed: "
    if [ "$role" = worker ]; then
      line_show_worker asks
      if [ -n "$OTHER" ]; then question="If the app's server showed a new code, paste it here (Enter to leave all as it is): "; fi
    elif [ -n "$OTHER" ]; then
      if line_status; then return 0; fi
      echo
      line_show_app
      question="If the second server was set up again or has a new address, paste its new code here (Enter to leave it): "
    fi
    ask_code "$other" "$question"
    if [ -z "$CODE" ]; then
      # (Without a terminal nobody was asked.)
      [ -n "$OTHER" ] || ! { : </dev/tty; } 2>/dev/null || { echo "No code, so nothing was changed, and the servers aren't connected yet. Start again with:"; printf '\n  %sstormcentral-line\n\n' "$(sudo_word)"; return 1; }
      return 0
    fi
  else
    find_code "$other" "$*" || return 1
  fi
  OTHER=$CODE
  line_save
  if [ "$role" = app ]; then
    line_call "$CODE_IP" "$CODE_PORT" "$CODE_KEY"
    echo
    echo "For the app nothing has changed."
    if line_answers 3; then echo "Connected to the second server ($CODE_IP). There's nothing more to do on either server."; else echo; line_show_app; fi
    return 0
  fi
  line_answer "$CODE_IP" "$CODE_KEY"
  line_is_right "$CODE_IP" || { echo "SSH on this server doesn't let the line through as it should. Send the output of: sshd -T | grep -i -E 'forward|pubkey|hostkey'"; return 1; }
  echo
  echo "Waiting for the app's server to call (up to a minute) ..."
  for _ in $(seq 60); do
    if line_is_up; then
      echo "Connected. That was the last step: there's nothing more to do on either server."
      forecast_says 8090
      echo "The app doesn't use it yet. That's switched on later, on the app's server."
      return 0
    fi
    sleep 1
  done
  echo "It hasn't called yet. This server has done its part. Now on the app's server, to see how the line is there:"
  printf '\n  sudo stormcentral-line\n\n'
}

# Read by another script it only brings its functions; as a command, or piped into bash, it runs.
if [ "${BASH_SOURCE[0]:-$0}" = "$0" ] || [ -z "${BASH_SOURCE[0]:-}" ]; then
  set -euo pipefail
  if [ "${0##*/}" = bash ] && [ "$(id -u)" = 0 ]; then
    # Piped: it puts itself in its place first.
    new=$(mktemp)
    curl -fsSL --retry 3 "https://raw.githubusercontent.com/KingCreeper531/StormCentral/${STORMCENTRAL_BRANCH:-main}/vps/line.sh" -o "$new"
    bash -n "$new"
    install -m 755 "$new" /usr/local/bin/stormcentral-line
    rm -f "$new"
    exec /usr/local/bin/stormcentral-line "$@"
  fi
  line_command "$@"
fi
